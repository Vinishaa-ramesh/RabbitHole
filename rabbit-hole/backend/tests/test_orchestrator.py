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


# ---------------------------------------------------------------------------
# Task 14.5: multi-source derivation (search, retrieval and LLM calls mocked)
# ---------------------------------------------------------------------------
import asyncio
import os
import json
import logging
from types import SimpleNamespace

from app.models.schema import Source, StringLink
from app.pipeline.entity_extractor import Entity
from app.pipeline.image_resolver import ImageResolutionStats

_STORY = "Alice Smith met Bob Jones in Paris. " * 3
_NAME = st.from_regex(r"[A-Z][a-z]{3,8} [A-Z][a-z]{3,8}", fullmatch=True)


class _LLM:
    def __init__(self, content: str) -> None:
        self.chat = SimpleNamespace(completions=SimpleNamespace(create=AsyncMock(
            return_value=SimpleNamespace(choices=[SimpleNamespace(message=SimpleNamespace(content=content))])
        )))


def _frames(sources, extract, *, search=(), links=(), story=_STORY, resolve=None):
    """Run the pipeline with every external dependency mocked; return decoded frames."""
    os.environ.setdefault("LLM_API_KEY", "test-key")
    os.environ.setdefault("SEARCH_API_KEY", "test-key")

    async def go():
        pipe = ResearchPipeline(session_id="s")
        pipe._extractor.extract = MagicMock(side_effect=extract)
        pipe._search_agent.search = MagicMock(return_value=list(search))
        pipe._source_retriever.retrieve = AsyncMock(return_value=list(sources))
        pipe._dispute_client = _LLM('{"conflict": false}')
        pipe._relationship_builder.build_links = AsyncMock(return_value=list(links))
        pipe._trail_builder._client = _LLM("[]")
        pipe._turning_point_id._client = _LLM("{}")
        pipe._image_resolver.resolve = resolve or AsyncMock(return_value=[])
        out = [f async for f in pipe.run(story)]
        return pipe, out

    pipe, raw = asyncio.run(go())
    return pipe, [json.loads(f[len("data: "):]) for f in raw]


def _result(frames):
    assert frames[-1]["type"] == "pipeline.complete", frames[-1]
    return frames[-1]["data"]


def _src(i: int, excerpt: str) -> Source:
    return Source(id=f"s{i}", url=f"https://news.example/{i}", excerpt=excerpt)


@settings(max_examples=25, deadline=None)
@given(names=st.lists(_NAME, min_size=1, max_size=4, unique_by=str.casefold))
def test_property_extraction_runs_on_each_discovered_source(names):
    """Feature: detective-board-redesign, Property 37: extraction runs on Discovered_Source text, not only the story."""
    sources = [_src(i, f"{n} was named here.") for i, n in enumerate(names)]
    calls: list[str] = []

    def extract(text):
        calls.append(text)
        return [] if text == _STORY else [e for e in [Entity(name=n, type="person", context="c") for n in names] if e.name in text]

    result = _result(_frames(sources, extract, search=[object()] * len(sources))[1])
    assert _STORY in calls and all(s.excerpt in calls for s in sources)
    titles = {c["title"] for c in result["cards"]}
    assert set(names) <= titles  # found only in discovered sources, still carded


@settings(max_examples=25, deadline=None)
@given(names=st.lists(_NAME, min_size=1, max_size=4, unique_by=str.casefold), in_story=st.booleans())
def test_property_every_card_cites_existing_sources_with_verbatim_support(names, in_story):
    """Feature: detective-board-redesign, Property 38: every Card cites existing Sources with verbatim excerpt support."""
    story = _STORY + " ".join(names) if in_story else _STORY
    sources = [_src(i, f"{n} appeared in this report.") for i, n in enumerate(names)]
    ents = [Entity(name=n, type="person", context="c") for n in names]
    result = _result(_frames(sources, lambda t: [e for e in ents if e.name in t], search=[object()] * len(names), story=story)[1])
    by_id = {s["id"]: s for s in result["sources"]}
    for card in result["cards"]:
        for sid in [card["source_id"], *card["additional_source_ids"]]:
            assert sid in by_id and by_id[sid]["excerpt"].strip()
        if card["type"] != "story":
            assert any(
                card["title"].casefold() in by_id[sid]["excerpt"].casefold()
                for sid in [card["source_id"], *card["additional_source_ids"]]
            )


@settings(max_examples=25, deadline=None)
@given(name=_NAME, k=st.integers(1, 4))
def test_property_entity_in_many_sources_is_one_card_with_all_sources(name, k):
    """Feature: detective-board-redesign, Property 39: one card references every source naming the entity."""
    sources = [_src(i, f"{name} said {i}.") for i in range(k)]
    extract = lambda t: [Entity(name=name, type="person", context="c")]
    result = _result(_frames(sources, extract, search=[object()] * k)[1])
    cards = [c for c in result["cards"] if c["title"] == name]
    assert len(cards) == 1
    # Story does not name the entity here, so the first discovered source leads.
    assert [cards[0]["source_id"], *cards[0]["additional_source_ids"]] == [s.id for s in sources]


@settings(max_examples=25, deadline=None)
@given(real=_NAME, fake=_NAME)
def test_property_unsupported_citations_are_discarded(real, fake):
    """Feature: detective-board-redesign, Property 40: unsupported citations are discarded, never fabricated."""
    from hypothesis import assume

    assume(real.casefold() != fake.casefold())
    src = _src(0, f"{real} chaired the board.")
    bad_links = [
        StringLink(id="l1", source_card_id=real, target_card_id=real, label="x", source_id="missing", evidence_quote="q"),
        StringLink(id="l2", source_card_id=real, target_card_id=real, label="x", source_id="s0", evidence_quote="not in text"),
    ]
    ents = [Entity(name=real, type="person", context="c"), Entity(name=fake, type="person", context="c")]
    _, frames = _frames([src], lambda t: ents if t != _STORY else [], search=[object()], links=bad_links)
    result = _result(frames)
    titles = {c["title"] for c in result["cards"]}
    assert real in titles and fake not in titles
    assert result["links"] == [] and not any(f["type"] == "link.added" for f in frames)


@settings(max_examples=25, deadline=None)
@given(n_search=st.integers(0, 5), name=_NAME)
def test_property_no_discovered_source_still_yields_story_cards_and_message(n_search, name):
    """Feature: detective-board-redesign, Property 41: no Discovered_Source still produces story cards and a message."""
    extract = lambda t: [Entity(name=name, type="person", context="c")]
    story = f"{name} " + _STORY
    frames = _frames([], extract, search=[object()] * n_search, story=story)[1]
    msg = next(f for f in frames if f["type"] == "pipeline.message")["data"]
    assert msg["message"] == "No further sources were retrieved." and msg["failed_or_empty_count"] == n_search
    result = _result(frames)
    assert {c["title"] for c in result["cards"]} == {"Original Story", name}
    story_id = next(c for c in result["cards"] if c["type"] == "story")["source_id"]
    assert all(c["source_id"] == story_id and c["additional_source_ids"] == [] for c in result["cards"])


def test_empty_excerpt_sources_count_as_no_source_and_snippet_only_entity_gets_no_card():
    empty = _src(0, "   ")
    snippet = SimpleNamespace(snippet="Zed Quill resigned yesterday", url="https://x.example")
    seen: list[str] = []

    def extract(text):
        seen.append(text)
        return []

    frames = _frames([empty], extract, search=[snippet])[1]
    assert seen == [_STORY]  # neither the blank excerpt nor the search snippet is extracted
    assert any(f["type"] == "pipeline.message" for f in frames)
    assert all("Zed Quill" not in c["title"] for c in _result(frames)["cards"])


def test_sourcing_summary_log_has_counts_and_no_source_text(caplog):
    src = _src(0, "Carol White chaired the Acme Board.")
    extract = lambda t: [] if t == _STORY else [Entity(name="Carol White", type="person", context="c")]
    with caplog.at_level(logging.INFO, logger="app.pipeline.orchestrator"):
        _frames([src], extract, search=[object()] * 3)
    line = next(r.getMessage() for r in caplog.records if "pipeline_sourcing_summary" in r.getMessage())
    assert "discovered=3 retrieved=1 failed=2" in line and '"s0": 1' in line
    assert "Carol" not in line and "Acme" not in line and "https://" not in line
    assert "Alice Smith" not in line


def test_unsupported_citation_log_has_required_fields_and_no_source_text(caplog):
    src = _src(0, "Nothing useful, SECRETTEXT.")
    extract = lambda t: [] if t == _STORY else [Entity(name="Invented Person", type="person", context="c")]
    with caplog.at_level(logging.WARNING, logger="app.pipeline.orchestrator"):
        _frames([src], extract, search=[object()])
    rec = next(r.getMessage() for r in caplog.records if "unsupported_citation" in r.getMessage())
    assert "request_id=" in rec and "session_id=s" in rec and "stage=EntityExtractor(source)" in rec
    assert "SECRETTEXT" not in rec and "Invented" not in rec


def test_image_resolution_summary_logged_once_at_info_with_counts(caplog):
    async def resolve(cards, entities, sources, *, stats: ImageResolutionStats, **kw):
        stats.resolved, stats.no_unique_match, stats.failed = 2, 3, 1
        return []

    with caplog.at_level(logging.DEBUG, logger="app.pipeline.orchestrator"):
        _frames([], lambda t: [Entity(name="Alice Smith", type="person", context="c")], resolve=resolve)
    recs = [r for r in caplog.records if "image_resolution_summary" in r.getMessage()]
    assert len(recs) == 1 and recs[0].levelno == logging.INFO
    msg = recs[0].getMessage()
    assert "resolved=2 no_unique_match=3 failed=1" in msg and "stage=ImageResolver" in msg
    assert "request_id=" in msg and "session_id=s" in msg and "Alice" not in msg
