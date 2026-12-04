"""SourceRetriever: fetch each search result URL and produce Source records."""

from __future__ import annotations

import asyncio
import logging
import uuid

import httpx
import trafilatura

from app.models.schema import Source
from app.pipeline.search_agent import SearchResult

logger = logging.getLogger(__name__)

_USER_AGENT = (
    "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) "
    "AppleWebKit/537.36 (KHTML, like Gecko) "
    "Chrome/124.0.0.0 Safari/537.36"
)

_EXCERPT_MAX = 500
_CONCURRENCY = 8
_FETCH_TIMEOUT = 10.0


def _truncate(text: str) -> str:
    """Truncate to exactly 500 characters."""
    return text[:_EXCERPT_MAX]


class SourceRetriever:
    """Retrieve pages from search results and produce Source objects."""

    async def retrieve(self, search_results: list[SearchResult]) -> list[Source]:
        """Fetch results concurrently (bounded); result order is preserved."""
        semaphore = asyncio.Semaphore(_CONCURRENCY)
        # One fetch per URL, first occurrence wins, order preserved.
        unique: dict[str, SearchResult] = {}
        for r in search_results:
            unique.setdefault(r.url, r)
        search_results = list(unique.values())
        async with httpx.AsyncClient(
            follow_redirects=True,
            timeout=_FETCH_TIMEOUT,
            headers={"User-Agent": _USER_AGENT},
        ) as client:

            async def fetch_one(result: SearchResult) -> Source | None:
                async with semaphore:
                    return await self._fetch_source(client, result)

            fetched = await asyncio.gather(*(fetch_one(r) for r in search_results))
        return [s for s in fetched if s is not None]

    async def _fetch_source(
        self, client: httpx.AsyncClient, result: SearchResult
    ) -> Source | None:
        try:
            response = await client.get(result.url)
            if response.status_code >= 400:
                logger.debug("Skipping %s — HTTP %s", result.url, response.status_code)
                return None
            # Treat retrieved text as untrusted data — extract via trafilatura,
            # do not forward raw HTML as LLM instructions.
            text = trafilatura.extract(
                response.text,
                include_comments=False,
                include_tables=False,
            )
            if not text or not text.strip():
                logger.debug("Skipping %s — empty body after extraction", result.url)
                return None

            metadata = trafilatura.extract_metadata(response.text)
            pub_date: str | None = None
            if metadata and metadata.date:
                pub_date = metadata.date

            return Source(
                id=str(uuid.uuid4()),
                url=result.url,
                excerpt=_truncate(text.strip()),
                publication_date=pub_date,
            )
        except Exception as exc:  # noqa: BLE001
            logger.debug("Skipping %s — %s", result.url, exc)
            return None
