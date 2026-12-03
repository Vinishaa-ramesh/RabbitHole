"""Tests for TrailBuilder and TurningPointIdentifier output (LLM mocked).

Property 5, 6, 17, 19.  Validates: Requirements 2.7, 2.8, 6.2, 6.3, 6.7, 8.4
"""

from __future__ import annotations

import asyncio
import json
from types import SimpleNamespace
from unittest.mock import AsyncMock

from hypothesis import HealthCheck, given, settings, strategies as st

from app.models.schema import Card, PipelineResult, Source
from app.pipeline.trail_builder import TrailBuilder
from app.pipeline.turning_point import FORBIDDEN_TERMS, TurningPointIdentifier

SETTINGS = settings(max_examples=60, deadline=None, suppress_health_check=[HealthCheck.too_slow])


def _fake_client(content: str):
    """Mock Groq client whose completion returns ``content``."""
    resp = SimpleNamespace(choices=[SimpleNamespace(message=SimpleNamespace(content=content))])
    client = SimpleNamespace()
    client.chat = SimpleNamespace(completions=SimpleNamespace(create=AsyncMock(return_value=resp)))
    return client


def _trail_builder(content: str) -> TrailBuilder:
    tb = TrailBuilder(api_key="test")
    tb._client = _fake_client(content)
    return tb


def _identifier(content: str) -> TurningPointIdentifier:
    tp = TurningPointIdentifier(api_key="test")
    tp._client = _fake_client(content)
    return tp


# ---------------------------------------------------------------------------
# Strategies
# ---------------------------------------------------------------------------

_dates = st.one_of(st.none(), st.dates().map(lambda d: d.isoformat()))
_text = st.text(
    alphabet=st.characters(whitelist_categories=("L", "N", "Zs")), min_size=1, max_size=40
).filter(lambda t: t.strip())


@st.composite
def board(draw):
    n_src = draw(st.integers(1, 4))
    sources = [
        Source(id=f"s{i}", url=f"https://example.com/{i}", excerpt="excerpt text",
               publication_date=draw(_dates))
        for i in range(n_src)
    ]
    n_cards = draw(st.integers(1, 6))
    cards = [
        Card(
            id=f"c{i}",
            type=draw(st.sampled_from(["event", "person", "organization", "document"])),
            title=draw(_text),
            date=draw(_dates),  # arbitrary pre-existing date (may disagree with source)
            source_id=f"s{draw(st.integers(0, n_src - 1))}",
        )
        for i in range(n_cards)
    ]
    return cards, sources


# ---------------------------------------------------------------------------
# Property 5
# ---------------------------------------------------------------------------


@SETTINGS
@given(board(), st.data())
def test_property_5_event_dates_equal_source_publication_date(b, data):
    """**Validates: Requirements 2.7**"""
    cards, sources = b
    order = data.draw(st.permutations([c.id for c in cards]))
    tb = _trail_builder(json.dumps(order))
    asyncio.run(tb.build(cards, sources))
    pub = {s.id: s.publication_date for s in sources}
    for c in cards:
        if c.type == "event":
            assert c.date == pub[c.source_id]


# ---------------------------------------------------------------------------
# Properties 6, 17, 19
# ---------------------------------------------------------------------------

_BAD = st.sampled_from(FORBIDDEN_TERMS)
_explanation = st.one_of(
    _text,
    st.just(""),
    st.tuples(_text, _BAD, _text).map(lambda t: f"{t[0]} {t[1].upper()} {t[2]}"),
)


@st.composite
def llm_response(draw, card_ids, source_ids):
    def entry():
        return {
            "card_id": draw(st.one_of(st.sampled_from(card_ids), st.just("nonexistent"))),
            "explanation": draw(_explanation),
            "source_id": draw(st.one_of(st.sampled_from(source_ids), st.just("bogus"))),
        }

    return json.dumps({
        "turning_point": entry(),
        "runner_ups": [entry() for _ in range(draw(st.integers(0, 4)))],
    })


@SETTINGS
@given(board(), st.data())
def test_properties_6_17_19_turning_point_output(b, data):
    """**Validates: Requirements 2.8, 6.2, 6.3, 6.7, 8.4**"""
    cards, sources = b
    trail = [c.id for c in cards]
    content = data.draw(llm_response([c.id for c in cards], [s.id for s in sources]))
    tp, runner_ups = asyncio.run(_identifier(content).identify(trail, cards, sources))

    result = PipelineResult(
        session_id="x", cards=cards, links=[], sources=sources,
        trail=trail, turning_point=tp, runner_ups=runner_ups,
    )
    # Property 6
    assert result.cards is not None and result.links is not None
    assert result.sources is not None and result.trail is not None
    assert result.turning_point is not None
    assert 0 <= len(result.runner_ups) <= 2
    # Property 17
    assert tp.source_id in {s.id for s in sources}
    assert tp.explanation.strip()
    # Property 19
    for text in [tp.explanation, *(r.explanation for r in runner_ups)]:
        assert not any(term in text.lower() for term in FORBIDDEN_TERMS)


# ---------------------------------------------------------------------------
# Unit tests
# ---------------------------------------------------------------------------


def _simple():
    sources = [Source(id="s0", url="https://e.com", excerpt="x", publication_date="2020-01-02")]
    cards = [
        Card(id="c0", type="event", title="A", date="1999-01-01", source_id="s0"),
        Card(id="c1", type="event", title="B", source_id="s0"),
    ]
    return cards, sources


def test_trail_builder_overrides_llm_dates_with_source_date():
    cards, sources = _simple()
    asyncio.run(_trail_builder('["c1","c0"]').build(cards, sources))
    assert [c.date for c in cards] == ["2020-01-02", "2020-01-02"]


def test_trail_builder_failure_falls_back_to_insertion_order():
    cards, sources = _simple()
    tb = TrailBuilder(api_key="test")
    tb._client = SimpleNamespace(chat=SimpleNamespace(completions=SimpleNamespace(
        create=AsyncMock(side_effect=RuntimeError("boom")))))
    assert asyncio.run(tb.build(cards, sources)) == ["c0", "c1"]


def test_guilt_language_in_explanation_is_replaced():
    cards, sources = _simple()
    content = json.dumps({
        "turning_point": {"card_id": "c0", "explanation": "The manager was GUILTY.", "source_id": "s0"},
        "runner_ups": [{"card_id": "c1", "explanation": "He is to blame.", "source_id": "s0"}],
    })
    tp, ru = asyncio.run(_identifier(content).identify(["c0", "c1"], cards, sources))
    assert "guilty" not in tp.explanation.lower() and tp.explanation
    assert ru == []


def test_invalid_source_id_is_replaced_with_card_source():
    cards, sources = _simple()
    content = json.dumps({
        "turning_point": {"card_id": "c0", "explanation": "A possible turning point.", "source_id": "fake"},
        "runner_ups": [],
    })
    tp, _ = asyncio.run(_identifier(content).identify(["c0"], cards, sources))
    assert tp.source_id == "s0"


def test_llm_failure_returns_valid_fallback():
    cards, sources = _simple()
    ident = TurningPointIdentifier(api_key="test")
    ident._client = SimpleNamespace(chat=SimpleNamespace(completions=SimpleNamespace(
        create=AsyncMock(side_effect=RuntimeError("boom")))))
    tp, ru = asyncio.run(ident.identify(["c0"], cards, sources))
    assert tp.source_id == "s0" and tp.explanation and ru == []


def test_runner_ups_capped_at_two():
    cards = [Card(id=f"c{i}", type="event", title="t", source_id="s0") for i in range(5)]
    sources = [Source(id="s0", url="https://e.com", excerpt="x")]
    content = json.dumps({
        "turning_point": {"card_id": "c0", "explanation": "ok", "source_id": "s0"},
        "runner_ups": [{"card_id": f"c{i}", "explanation": "ok", "source_id": "s0"} for i in range(1, 5)],
    })
    _, ru = asyncio.run(_identifier(content).identify([c.id for c in cards], cards, sources))
    assert len(ru) == 2
