"""Property test for SourceRetriever excerpt truncation (Property 3)."""

import asyncio
from unittest.mock import AsyncMock, MagicMock, patch

from hypothesis import given, settings
from hypothesis import strategies as st

from app.pipeline.search_agent import SearchResult
from app.pipeline.source_retriever import SourceRetriever, _truncate


@given(st.lists(st.text(min_size=0, max_size=3000), min_size=1, max_size=5))
@settings(max_examples=100, deadline=None)
def test_retrieved_source_excerpts_never_exceed_500_chars(article_texts: list[str]):
    """Property 3 (end to end): every Source.excerpt from SourceRetriever has len <= 500.

    **Validates: Requirements 2.4**
    """
    results = [
        SearchResult(url=f"https://example.com/{i}", title=f"t{i}", snippet="s")
        for i in range(len(article_texts))
    ]
    texts_by_html = {f"<html>{i}</html>": t for i, t in enumerate(article_texts)}

    async def fake_get(url: str, *args, **kwargs):
        idx = url.rsplit("/", 1)[-1]
        resp = MagicMock()
        resp.status_code = 200
        resp.text = f"<html>{idx}</html>"
        return resp

    def fake_extract(html: str, *args, **kwargs):
        return texts_by_html[html]

    with (
        patch("app.pipeline.source_retriever.httpx.AsyncClient.get", new=AsyncMock(side_effect=fake_get)),
        patch("app.pipeline.source_retriever.trafilatura.extract", side_effect=fake_extract),
        patch("app.pipeline.source_retriever.trafilatura.extract_metadata", return_value=None),
    ):
        sources = asyncio.run(SourceRetriever().retrieve(results))

    for src in sources:
        assert len(src.excerpt) <= 500
    # Sources with empty/whitespace-only extracted text are skipped.
    assert len(sources) == sum(1 for t in article_texts if t.strip())


@given(st.text(min_size=0, max_size=2000))
@settings(max_examples=500)
def test_excerpt_never_exceeds_500_chars(text: str):
    """Property 3: Source excerpts never exceed 500 characters."""
    result = _truncate(text)
    assert len(result) <= 500


@given(st.text(min_size=501, max_size=2000))
def test_long_text_truncated_to_exactly_500(text: str):
    """Text longer than 500 chars is truncated to exactly 500."""
    result = _truncate(text)
    assert len(result) == 500


@given(st.text(min_size=0, max_size=499))
def test_short_text_unchanged(text: str):
    """Text shorter than 500 chars is returned as-is."""
    result = _truncate(text)
    assert result == text


# ---------------------------------------------------------------------------
# Refinement 1.4 - fetch dedupe and bounded concurrency (exploration tests)
# **Validates: Requirements 2.4**
# ---------------------------------------------------------------------------


def _retrieve_with_fakes(urls: list[str], delay: float = 0.0):
    state = {"active": 0, "max_active": 0, "fetched": []}

    async def fake_get(url: str, *args, **kwargs):
        state["active"] += 1
        state["max_active"] = max(state["max_active"], state["active"])
        state["fetched"].append(url)
        await asyncio.sleep(delay)
        state["active"] -= 1
        resp = MagicMock()
        resp.status_code = 200
        resp.text = "<html>x</html>"
        return resp

    results = [SearchResult(url=u, title="t", snippet="s") for u in urls]
    with (
        patch("app.pipeline.source_retriever.httpx.AsyncClient.get", new=AsyncMock(side_effect=fake_get)),
        patch("app.pipeline.source_retriever.trafilatura.extract", return_value="Some article text."),
        patch("app.pipeline.source_retriever.trafilatura.extract_metadata", return_value=None),
    ):
        sources = asyncio.run(SourceRetriever().retrieve(results))
    return sources, state


def test_duplicate_urls_are_fetched_once_and_order_preserved():
    urls = ["https://a.example/1", "https://a.example/2", "https://a.example/1", "https://a.example/3"]
    sources, state = _retrieve_with_fakes(urls)
    assert sorted(state["fetched"]) == ["https://a.example/1", "https://a.example/2", "https://a.example/3"]
    assert [s.url for s in sources] == ["https://a.example/1", "https://a.example/2", "https://a.example/3"]


def test_fetch_concurrency_never_exceeds_eight():
    urls = [f"https://a.example/{i}" for i in range(20)]
    sources, state = _retrieve_with_fakes(urls, delay=0.02)
    assert len(sources) == 20
    assert 2 <= state["max_active"] <= 8, state["max_active"]
