"""SearchAgent: query Tavily for public sources related to extracted entities."""

from __future__ import annotations

import logging
import os
from concurrent.futures import ThreadPoolExecutor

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


SEARCH_CONCURRENCY = 4
RESULTS_PER_QUERY = 3  # keep provider usage low
_NAME_MAX = 200
_CONTEXT_MAX = 200

# Shared across pipeline runs so concurrent runs cannot multiply the bound.
_EXECUTOR = ThreadPoolExecutor(max_workers=SEARCH_CONCURRENCY, thread_name_prefix="search")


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

    def _build_query(self, entity: Entity) -> str:
        name = " ".join(entity.name.split())[:_NAME_MAX]
        context = " ".join(entity.context.split())[:_CONTEXT_MAX]
        return f"{name} {context}"

    def _search_one(self, query: str) -> list[SearchResult] | None:
        """Run one query; return None on failure (isolated from other queries)."""
        try:
            response = self._client.search(query, max_results=RESULTS_PER_QUERY)
            found: list[SearchResult] = []
            for item in response.get("results", []):
                url = item.get("url", "")
                if not url or _is_blocked(url):
                    continue
                found.append(
                    SearchResult(
                        url=url,
                        title=item.get("title", ""),
                        snippet=item.get("content", ""),
                    )
                )
            return found
        except Exception as exc:  # noqa: BLE001
            logger.warning("SearchAgent: query failed error=%s", type(exc).__name__)
            return None

    def search(self, entities: list[Entity]) -> list[SearchResult]:
        """Search for public sources for each entity.

        A query is built from each entity's name and context. Identical queries
        run once; unique queries run concurrently (at most ``SEARCH_CONCURRENCY``
        at a time) and results are reassembled in query order. Results from
        known paywall domains are filtered out and duplicate URLs removed.
        """
        queries = list(dict.fromkeys(self._build_query(e) for e in entities))
        futures = {q: _EXECUTOR.submit(self._search_one, q) for q in queries}
        raw_results: list[SearchResult] = []
        failures = 0
        for query in queries:
            found = futures[query].result()
            if found is None:
                failures += 1
            else:
                raw_results.extend(found)
        logger.info(
            "search_summary stage=SearchAgent queries=%d unique=%d results=%d failures=%d",
            len(entities), len(queries), len(raw_results), failures,
        )
        # Deduplicate by URL while preserving order.
        seen: set[str] = set()
        deduped: list[SearchResult] = []
        for result in raw_results:
            if result.url not in seen:
                seen.add(result.url)
                deduped.append(result)
        return deduped
