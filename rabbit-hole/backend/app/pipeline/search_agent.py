"""SearchAgent: query Tavily for public sources related to extracted entities."""

from __future__ import annotations

import logging
import os

from pydantic import BaseModel
from tavily import TavilyClient

from app.pipeline.entity_extractor import Entity

logger = logging.getLogger(__name__)

# Domains known to be entirely paywalled — skip them proactively.
_URL_BLOCKLIST = [
    "wsj.com",
    "ft.com",
    "thetimes.co.uk",
    "theathletic.com",
    "bloomberg.com",
    "nytimes.com",
    "economist.com",
    "newyorker.com",
]


class SearchResult(BaseModel):
    url: str
    title: str
    snippet: str


def _is_blocked(url: str) -> bool:
    lower = url.lower()
    return any(domain in lower for domain in _URL_BLOCKLIST)


class SearchAgent:
    """Query Tavily for each extracted entity and return public search results."""

    def __init__(self, api_key: str | None = None) -> None:
        self._client = TavilyClient(api_key=api_key or os.environ["SEARCH_API_KEY"])

    def search(self, entities: list[Entity]) -> list[SearchResult]:
        """Search for public sources for each entity.

        For each entity a query is constructed from the entity name and its
        context.  Results from known paywall domains are filtered out.
        Duplicate URLs are removed while preserving insertion order.
        """
        raw_results: list[SearchResult] = []

        for entity in entities:
            query = f"{entity.name} {entity.context}"
            try:
                response = self._client.search(query, max_results=5)
                for item in response.get("results", []):
                    url = item.get("url", "")
                    if not url or _is_blocked(url):
                        continue
                    raw_results.append(
                        SearchResult(
                            url=url,
                            title=item.get("title", ""),
                            snippet=item.get("content", ""),
                        )
                    )
            except Exception as exc:  # noqa: BLE001
                logger.warning(
                    "SearchAgent: search failed for entity %r: %s",
                    entity.name,
                    exc,
                )

        # Deduplicate by URL while preserving order.
        seen: set[str] = set()
        deduped: list[SearchResult] = []
        for result in raw_results:
            if result.url not in seen:
                seen.add(result.url)
                deduped.append(result)
        return deduped
