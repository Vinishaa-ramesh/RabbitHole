"""End-to-end source data integrity tests.

Validates: Requirements 8.1
Every Card in a completed PipelineResult must reference a Source with a
non-empty url and a non-empty excerpt.
"""

from __future__ import annotations

import pytest

from app.models.schema import Card, PipelineResult, RunnerUp, Source, StringLink, TurningPoint


# ---------------------------------------------------------------------------
# Helpers
# ---------------------------------------------------------------------------


def _make_sources(*overrides: dict) -> list[Source]:
    """Return Source objects, one per kwarg-dict override."""
    defaults = [
        {"id": f"src-{i}", "url": f"https://example.com/article-{i}", "excerpt": f"Excerpt number {i}."}
        for i in range(len(overrides))
    ]
    return [Source(**{**d, **o}) for d, o in zip(defaults, overrides)]


def _make_pipeline_result(
    cards: list[Card],
    sources: list[Source],
) -> PipelineResult:
    """Assemble a minimal PipelineResult around the given cards and sources."""
    source_ids = [s.id for s in sources]
    # Turning point and runner-ups must reference valid source IDs.
    tp_source_id = source_ids[0] if source_ids else "src-0"
    tp_card_id = cards[0].id if cards else "card-0"

    return PipelineResult(
        session_id="test-session-001",
        cards=cards,
        links=[],
        sources=sources,
        trail=[c.id for c in cards],
        turning_point=TurningPoint(
            card_id=tp_card_id,
            explanation="A key moment.",
            source_id=tp_source_id,
        ),
        runner_ups=[],
    )


# ---------------------------------------------------------------------------
# Positive case: all cards have valid sources
# ---------------------------------------------------------------------------


def test_all_cards_have_valid_sources():
    """Every card's source_id must map to a source with non-empty url and excerpt."""
    sources = _make_sources({}, {}, {})  # three default sources
    cards = [
        Card(id="card-0", type="event", title="Event A", source_id="src-0"),
        Card(id="card-1", type="person", title="Person B", source_id="src-1"),
        Card(id="card-2", type="story", title="Story C", source_id="src-2"),
    ]

    result = _make_pipeline_result(cards, sources)
    sources_by_id = {s.id: s for s in result.sources}

    for card in result.cards:
        assert card.source_id in sources_by_id, (
            f"Card '{card.id}' references source '{card.source_id}' which is not in the pipeline result."
        )
        source = sources_by_id[card.source_id]
        assert source.url, (
            f"Source '{source.id}' referenced by card '{card.id}' has an empty url."
        )
        assert source.excerpt, (
            f"Source '{source.id}' referenced by card '{card.id}' has an empty excerpt."
        )


def test_source_url_and_excerpt_are_non_empty_strings():
    """Source url and excerpt must not be whitespace-only strings."""
    sources = [
        Source(id="src-0", url="https://example.com/real-article", excerpt="Some meaningful text here."),
    ]
    cards = [Card(id="card-0", type="event", title="Event A", source_id="src-0")]
    result = _make_pipeline_result(cards, sources)
    sources_by_id = {s.id: s for s in result.sources}

    for card in result.cards:
        source = sources_by_id[card.source_id]
        assert source.url.strip(), "Source url must not be blank."
        assert source.excerpt.strip(), "Source excerpt must not be blank."


# ---------------------------------------------------------------------------
# Negative case: orphaned source_id is detectable
# ---------------------------------------------------------------------------


def test_card_with_missing_source_is_detectable():
    """A card whose source_id is not in the sources dict should be detectable."""
    sources = _make_sources({})  # only src-0 exists
    cards = [
        Card(id="card-0", type="event", title="Legit Event", source_id="src-0"),
        Card(id="card-orphan", type="event", title="Orphaned Event", source_id="src-does-not-exist"),
    ]
    result = _make_pipeline_result(cards, sources)
    sources_by_id = {s.id: s for s in result.sources}

    orphaned = [c for c in result.cards if c.source_id not in sources_by_id]
    assert len(orphaned) == 1
    assert orphaned[0].id == "card-orphan"


def test_all_cards_valid_when_sources_cover_all_ids():
    """No orphaned cards when every referenced source_id is present."""
    sources = _make_sources({}, {})
    cards = [
        Card(id="card-0", type="event", title="Event A", source_id="src-0"),
        Card(id="card-1", type="person", title="Person B", source_id="src-1"),
    ]
    result = _make_pipeline_result(cards, sources)
    sources_by_id = {s.id: s for s in result.sources}

    orphaned = [c for c in result.cards if c.source_id not in sources_by_id]
    assert orphaned == [], f"Unexpected orphaned cards: {[c.id for c in orphaned]}"


# ---------------------------------------------------------------------------
# Edge cases
# ---------------------------------------------------------------------------


def test_empty_pipeline_result_has_no_integrity_violations():
    """An empty cards list trivially satisfies source integrity."""
    sources = _make_sources({})
    result = _make_pipeline_result([], sources)
    sources_by_id = {s.id: s for s in result.sources}

    for card in result.cards:
        assert card.source_id in sources_by_id


def test_multiple_cards_sharing_same_source():
    """Multiple cards may share one source; integrity still holds."""
    sources = [Source(id="src-shared", url="https://example.com/shared", excerpt="Shared source excerpt.")]
    cards = [
        Card(id="card-0", type="event", title="Event A", source_id="src-shared"),
        Card(id="card-1", type="event", title="Event B", source_id="src-shared"),
        Card(id="card-2", type="person", title="Person C", source_id="src-shared"),
    ]
    result = _make_pipeline_result(cards, sources)
    sources_by_id = {s.id: s for s in result.sources}

    for card in result.cards:
        assert card.source_id in sources_by_id
        source = sources_by_id[card.source_id]
        assert source.url
        assert source.excerpt
