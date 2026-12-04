"""Preservation tests for the Rabbit Hole refinements bugfix (Property 2).

Written against the UNFIXED pipeline and expected to PASS both before and after the
fix. They cover inputs where none of the eight bug conditions holds: candidate sets
of 34 or fewer Cards (Story Card included), clean non-URL text, URL input, and
unchanged evidence-integrity rules. All external calls are mocked.

**Validates: Requirements 3.4, 3.5, 3.6, 3.7, 3.12**
"""

from __future__ import annotations

import asyncio
import json
import os
from types import SimpleNamespace
from unittest.mock import AsyncMock, MagicMock, patch

import pytest
from hypothesis import HealthCheck, given, settings
from hypothesis import strategies as st
from httpx import ASGITransport, AsyncClient

os.environ.setdefault("LLM_API_KEY", "test-key")
os.environ.setdefault("SEARCH_API_KEY", "test-key")

from app.main import app
from app.models.schema import Card, RunnerUp, Source, TurningPoint
from app.pipeline.entity_extractor import Entity
from app.pipeline.orchestrator import ResearchPipeline
from app.pipeline.search_agent import SearchResult
from app.pipeline.source_retriever import SourceRetriever
from app.pipeline.turning_point import FORBIDDEN_TERMS, TurningPointIdentifier

ENTITY_TYPES = ["person", "organization", "place", "event"]
TOO_SHORT = "Input is too short. Please provide at least 50 characters."


class _LLM:
    def __init__(self, content: str) -> None:
        self.chat = SimpleNamespace(completions=SimpleNamespace(create=AsyncMock(
            return_value=SimpleNamespace(choices=[SimpleNamespace(message=SimpleNamespace(content=content))])
        )))


def _run(story: str, extract, sources: list[Source] | None = None, *, quote: str | None = None,
         fetch_text: str | None = None, pipe_hook=None):
    """Run the pipeline with mocked stages; return (frames, extract_mock, pipe)."""
    sources = sources or []
    extract_mock = MagicMock(side_effect=extract)

    async def trail(cards, srcs):
        return [c.id for c in cards]

    async def tp(trail_ids, cards, srcs):
        return (
            TurningPoint(card_id=cards[-1].id, explanation="A possible turning point.", source_id=srcs[0].id),
            [RunnerUp(card_id=cards[0].id, explanation="Another possible turning point.", source_id=srcs[0].id)],
        )

    async def go():
        pipe = ResearchPipeline(session_id="s")
        pipe._extractor.extract = extract_mock
        pipe._search_agent.search = MagicMock(return_value=[object()] * len(sources))
        pipe._source_retriever.retrieve = AsyncMock(return_value=sources)
        pipe._dispute_client = _LLM('{"conflict": false}')
        pipe._relationship_builder._client = _LLM(json.dumps({
            "has_relationship": True,
            "quoted_sentence": quote if quote is not None else story[:20],
            "label": "linked",
        }))
        pipe._trail_builder.build = trail
        pipe._turning_point_id.identify = tp
        pipe._image_resolver.resolve = AsyncMock(return_value=[])
        if fetch_text is not None:
            pipe._fetcher.fetch = AsyncMock(return_value=fetch_text)
        if pipe_hook:
            pipe_hook(pipe)
        frames = [f async for f in pipe.run(story)]
        return frames, pipe

    raw, pipe = asyncio.run(go())
    return [json.loads(f[len("data: "):]) for f in raw], extract_mock, pipe


def _entities(n: int) -> tuple[str, list[Entity]]:
    ents = [
        Entity(
            name=f"Zed{i:02d}",
            type=ENTITY_TYPES[i % 4],
            context=f"A distinct context sentence number {i} about Zed{i:02d} here.",
        )
        for i in range(n)
    ]
    story = " ".join(e.name for e in ents) + " were all mentioned in this very long story text."
    return story, ents


# ---------------------------------------------------------------------------
# Small candidate sets: Cards, Sources, links, Trail, Turning Point, SSE order
# ---------------------------------------------------------------------------


@given(n=st.integers(min_value=1, max_value=33))
@settings(max_examples=12, deadline=None, suppress_health_check=[HealthCheck.too_slow])
def test_up_to_34_cards_are_all_emitted_with_closed_references_and_stable_sse_order(n: int):
    """**Validates: Requirements 3.5, 3.12**"""
    story, ents = _entities(n)
    frames, _, _ = _run(story, lambda text: ents if text == story else [])

    types = [f["type"] for f in frames]
    assert types[-1] == "pipeline.complete"
    assert types[-2] == "turning_point.identified"
    assert set(types) <= {
        "pipeline.step", "pipeline.message", "card.added", "card.image",
        "link.added", "turning_point.identified", "pipeline.complete", "pipeline.error",
    }
    assert "pipeline.error" not in types
    steps = [f["data"]["step"] for f in frames if f["type"] == "pipeline.step"]
    assert steps == [
        "EntityExtractor", "SearchAgent", "SourceRetriever", "ImageResolver",
        "RelationshipBuilder", "TrailBuilder", "TurningPointIdentifier",
    ]

    added = [f["data"] for f in frames if f["type"] == "card.added"]
    complete = frames[-1]["data"]
    cards = complete["cards"]
    assert len(added) == len(cards) == 1 + n  # no cap below 35, no padding
    assert cards[0]["type"] == "story" and added[0]["type"] == "story"
    assert [c["id"] for c in cards] == [c["id"] for c in added]
    assert [c["title"] for c in cards[1:]] == [e.name for e in ents]  # extraction order

    ids = {c["id"] for c in cards}
    source_ids = {s["id"] for s in complete["sources"]}
    for link in complete["links"]:
        assert link["source_card_id"] in ids and link["target_card_id"] in ids
        assert link["source_id"] in source_ids
    assert set(complete["trail"]) <= ids
    assert complete["turning_point"]["card_id"] in ids
    assert complete["turning_point"]["source_id"] in source_ids
    for r in complete["runner_ups"]:
        assert r["card_id"] in ids and r["source_id"] in source_ids


def test_every_factual_card_cites_a_source_with_url_and_excerpt():
    """**Validates: Requirements 3.4**"""
    story, ents = _entities(5)
    s1 = Source(id="s1", url="https://a.example/1", excerpt="Zed01 and Zed02 appear here.")
    frames, _, _ = _run(story, lambda text: ents if text == story else [], sources=[s1])
    complete = frames[-1]["data"]
    by_id = {s["id"]: s for s in complete["sources"]}
    for card in complete["cards"]:
        for sid in [card["source_id"], *card["additional_source_ids"]]:
            assert sid in by_id
            assert by_id[sid]["url"]
            assert by_id[sid]["excerpt"]
        assert len(by_id[card["source_id"]]["excerpt"]) <= 500


def test_relationship_quote_must_be_verbatim_in_its_cited_source():
    """**Validates: Requirements 3.4**"""
    story, ents = _entities(4)
    frames, _, _ = _run(story, lambda text: ents if text == story else [], quote=story[:20])
    links = frames[-1]["data"]["links"]
    assert links, "a verbatim quote should produce links"
    sources = {s["id"]: s for s in frames[-1]["data"]["sources"]}
    for link in links:
        assert link["evidence_quote"] in sources[link["source_id"]]["excerpt"]

    frames, _, _ = _run(story, lambda text: ents if text == story else [], quote="A fabricated sentence not in any source")
    assert frames[-1]["data"]["links"] == []


def test_same_entity_in_several_sources_gives_one_card_citing_all():
    """**Validates: Requirements 3.12**"""
    story = "Alice Smith founded Acme Corp in 2010 and later moved to Paris."
    ents = [Entity(name="Alice Smith", type="person", context="Alice Smith founded the company.")]
    s1 = Source(id="s1", url="https://a.example/1", excerpt="Alice Smith spoke at the conference.")
    s2 = Source(id="s2", url="https://b.example/2", excerpt="Reporters met Alice Smith on Tuesday.")
    frames, _, _ = _run(story, lambda text: ents if text == story else [], sources=[s1, s2])
    alices = [c for c in frames[-1]["data"]["cards"] if c["title"] == "Alice Smith"]
    assert len(alices) == 1
    cited = {alices[0]["source_id"], *alices[0]["additional_source_ids"]}
    assert {"s1", "s2"} <= cited


def test_distinct_entities_sharing_a_source_are_not_merged():
    """**Validates: Requirements 3.12**"""
    story = "Alpha Person met Beta Person in this long story text about them."
    ents = [
        Entity(name="Alpha Person", type="person", context="Alpha is described by a first unique sentence."),
        Entity(name="Beta Person", type="person", context="Beta is described by a second unique sentence."),
    ]
    s1 = Source(id="s1", url="https://a.example/1", excerpt="Alpha Person and Beta Person spoke.")
    frames, _, _ = _run(story, lambda text: ents if text == story else [], sources=[s1])
    titles = [c["title"] for c in frames[-1]["data"]["cards"] if c["type"] != "story"]
    assert titles == ["Alpha Person", "Beta Person"]


# ---------------------------------------------------------------------------
# Source retrieval: unusable pages skipped, excerpts bounded
# ---------------------------------------------------------------------------


def test_blocked_paywalled_error_and_empty_pages_are_skipped():
    """**Validates: Requirements 3.6**"""
    results = [SearchResult(url=f"https://example.com/{k}", title=k, snippet="s")
               for k in ("ok", "blocked", "paywall", "boom", "empty", "long")]
    bodies = {"ok": "Good page text.", "empty": "   ", "long": "x" * 900}

    async def fake_get(url: str, *args, **kwargs):
        key = url.rsplit("/", 1)[-1]
        if key == "boom":
            raise RuntimeError("network down")
        resp = MagicMock()
        resp.status_code = {"blocked": 403, "paywall": 402}.get(key, 200)
        resp.text = key
        return resp

    with (
        patch("app.pipeline.source_retriever.httpx.AsyncClient.get", new=AsyncMock(side_effect=fake_get)),
        patch("app.pipeline.source_retriever.trafilatura.extract", side_effect=lambda html, *a, **k: bodies.get(html)),
        patch("app.pipeline.source_retriever.trafilatura.extract_metadata", return_value=None),
    ):
        sources = asyncio.run(SourceRetriever().retrieve(results))

    assert [s.url for s in sources] == ["https://example.com/ok", "https://example.com/long"]
    assert all(len(s.excerpt) <= 500 for s in sources)
    assert sources[1].excerpt == "x" * 500


# ---------------------------------------------------------------------------
# Neutral language in Turning Point and runner-ups
# ---------------------------------------------------------------------------


@given(term=st.sampled_from(FORBIDDEN_TERMS))
@settings(max_examples=len(FORBIDDEN_TERMS), deadline=None)
def test_guilt_or_blame_language_never_reaches_turning_point_or_runner_ups(term: str):
    """**Validates: Requirements 3.4**"""
    cards = [Card(id=f"c{i}", type="event", title=f"E{i}", body="b", source_id="s1") for i in range(3)]
    sources = [Source(id="s1", url="https://a.example", excerpt="text")]
    data = {
        "turning_point": {"card_id": "c1", "explanation": f"They were {term} here", "source_id": "s1"},
        "runner_ups": [
            {"card_id": "c0", "explanation": f"This shows {term}", "source_id": "s1"},
            {"card_id": "c2", "explanation": "A neutral possible turning point.", "source_id": "s1"},
        ],
    }
    ident = TurningPointIdentifier(api_key="k")
    tp, runners = ident._build_result(data, ["c0", "c1", "c2"], {c.id: c for c in cards}, sources)
    lowered = tp.explanation.lower()
    assert term not in lowered
    for r in runners:
        assert term not in r.explanation.lower()
    assert [r.card_id for r in runners] == ["c2"]


# ---------------------------------------------------------------------------
# Input handling: URL, clean text, rejected input
# ---------------------------------------------------------------------------

_WORDS = ["river", "bridge", "council", "report", "meeting", "october", "engineer", "budget",
          "inspection", "contract", "harbour", "minutes", "review", "survey", "tender"]


@st.composite
def _clean_text(draw):
    words = draw(st.lists(st.sampled_from(_WORDS), min_size=12, max_size=60))
    seps = draw(st.lists(st.sampled_from([" ", " ", " ", "\n"]), min_size=len(words), max_size=len(words)))
    text = "".join(w + s for w, s in zip(words, seps)).rstrip()
    assert len(text) >= 50
    return text


@given(text=_clean_text())
@settings(max_examples=25, deadline=None, suppress_health_check=[HealthCheck.too_slow])
def test_clean_non_url_text_reaches_extraction_byte_for_byte_and_bypasses_fetcher(text: str):
    """**Validates: Requirements 3.7**"""
    fetch = AsyncMock(return_value="should not be used")

    def hook(pipe):
        pipe._fetcher.fetch = fetch

    frames, extract, _ = _run(text, lambda t: [], pipe_hook=hook)
    assert extract.call_args_list[0][0][0] == text
    fetch.assert_not_called()
    story_card = next(c for c in frames[-1]["data"]["cards"] if c["type"] == "story")
    story_src = next(s for s in frames[-1]["data"]["sources"] if s["id"] == story_card["source_id"])
    assert story_src["excerpt"] == text[:500]
    assert story_src["url"] == "user-input"


def test_url_input_still_uses_article_fetcher():
    """**Validates: Requirements 3.7**"""
    article = "Alice Smith founded Acme Corp in 2010 and later moved to Paris."
    frames, extract, pipe = _run(
        "https://news.example/story", lambda t: [], fetch_text=article,
    )
    pipe._fetcher.fetch.assert_awaited_once_with("https://news.example/story")
    assert extract.call_args_list[0][0][0] == article
    assert frames[0] == {"type": "pipeline.step", "data": {"step": "ArticleFetcher"}}
    story_src = next(s for s in frames[-1]["data"]["sources"] if s["url"] == "https://news.example/story")
    assert story_src["excerpt"] == article


@pytest.mark.asyncio
@pytest.mark.parametrize("raw,detail", [
    ("", "Input is empty."),
    ("   \n\t  ", "Input is empty."),
    ("x" * 49, TOO_SHORT),
    ("   " + "y" * 20 + "   ", TOO_SHORT),
])
async def test_empty_and_under_50_char_input_rejected_before_pipeline(raw: str, detail: str):
    """**Validates: Requirements 3.7**"""
    with patch("app.routers.story._run_pipeline", new=AsyncMock()) as run_mock:
        async with AsyncClient(transport=ASGITransport(app=app), base_url="http://test") as client:
            resp = await client.post("/story/submit", json={"story": raw})
    assert resp.status_code == 422
    assert resp.json()["detail"] == detail
    run_mock.assert_not_called()


@pytest.mark.asyncio
async def test_clean_text_of_50_or_more_chars_is_accepted_and_starts_pipeline():
    """**Validates: Requirements 3.7**"""
    text = "x" * 50
    with patch("app.routers.story._run_pipeline", new=AsyncMock()) as run_mock:
        async with AsyncClient(transport=ASGITransport(app=app), base_url="http://test") as client:
            resp = await client.post("/story/submit", json={"story": text})
            await asyncio.sleep(0)
    assert resp.status_code == 200
    assert run_mock.called
