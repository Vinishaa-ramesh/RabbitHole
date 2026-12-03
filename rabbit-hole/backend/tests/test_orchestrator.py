"""Property test: non-URL input bypasses ArticleFetcher (Property 1)."""

from __future__ import annotations

import re
from unittest.mock import AsyncMock, MagicMock, patch

import pytest
from hypothesis import given, settings
from hypothesis import strategies as st

from app.pipeline.orchestrator import _is_url, ResearchPipeline


# ---------------------------------------------------------------------------
# Property 1: Non-URL text bypasses article fetcher
# ---------------------------------------------------------------------------

_URL_REGEX = re.compile(r"^https?://", re.IGNORECASE)


@given(
    st.text(min_size=50).filter(lambda s: not _URL_REGEX.match(s.strip()))
)
@settings(max_examples=200)
def test_is_url_returns_false_for_non_urls(text: str):
    """Non-URL text should not be classified as a URL."""
    assert not _is_url(text)


@given(
    st.one_of(
        st.just("https://example.com/article"),
        st.just("http://news.site.com/story/123"),
    )
)
def test_is_url_returns_true_for_urls(url: str):
    """URL strings should be classified as URLs."""
    assert _is_url(url)


@pytest.mark.anyio
@given(
    st.text(min_size=50, max_size=200).filter(
        lambda s: not _URL_REGEX.match(s.strip())
    )
)
@settings(max_examples=20)
async def test_non_url_does_not_call_article_fetcher(text: str):
    """Property 1: ArticleFetcher.fetch must NOT be called for non-URL inputs."""
    import os
    os.environ.setdefault("LLM_API_KEY", "test-key")
    os.environ.setdefault("SEARCH_API_KEY", "test-key")
    pipeline = ResearchPipeline(session_id="test-session")
    mock_fetch = AsyncMock(return_value="mock article text")

    # extract() is synchronous; raise to abort early and keep the test fast.
    def abort_early(*args, **kwargs):
        raise StopIteration("abort")

    with (
        patch.object(pipeline._fetcher, "fetch", mock_fetch),
        patch.object(pipeline._extractor, "extract", side_effect=abort_early),
    ):
        frames = []
        try:
            async for frame in pipeline.run(text):
                frames.append(frame)
        except (StopIteration, Exception):
            pass

    mock_fetch.assert_not_called()
