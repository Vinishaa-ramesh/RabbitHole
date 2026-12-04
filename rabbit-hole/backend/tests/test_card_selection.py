"""Bug-condition exploration tests for deterministic card selection (refinements 1.3, 1.7).

These encode the EXPECTED behaviour of ``app.pipeline.card_selection`` (design
section 3 and 7). They are expected to FAIL on unfixed code because the module
does not exist yet.

**Validates: Requirements 2.3, 2.7**
"""

from __future__ import annotations

import importlib

from hypothesis import given, settings
from hypothesis import strategies as st

from app.models.schema import Card, Source
from app.pipeline.entity_extractor import Entity

TYPES = ["person", "organization", "event", "document"]


def _mod():
    # Imported lazily so each test reports its own failure on unfixed code.
    return importlib.import_module("app.pipeline.card_selection")


def _sources(n: int) -> dict[str, Source]:
    return {
        f"s{i}": Source(id=f"s{i}", url=f"https://example.com/{i}", excerpt=f"excerpt {i}")
        for i in range(n)
    }


def _candidate(i: int, *, title=None, body=None, type_="person", source_ids=("s0",), story_index=None):
    m = _mod()
    title = title if title is not None else f"Entity {i}"
    body = body if body is not None else f"Distinct body text number {i} for entity {i} here."
    card = Card(
        id=f"card-{i}", type=type_, title=title, body=body,
        source_id=source_ids[0], additional_source_ids=list(source_ids[1:]),
    )
    return m.CardCandidate(
        entity=Entity(name=title, type=type_, context=body),
        card=card,
        source_ids=tuple(source_ids),
        story_index=story_index,
        discovery_index=i,
    )


def _story_card() -> Card:
    return Card(id="story", type="story", title="Original Story", body="b", source_id="s0")


def test_selection_caps_at_35_including_story_card():
    m = _mod()
    cands = [_candidate(i, type_=TYPES[i % 4]) for i in range(60)]
    result = m.select_cards(_story_card(), cands, _sources(1))
    assert len(result.cards) == 35
    assert result.cards[0].id == "story"


def test_selection_does_not_pad_when_fewer_candidates():
    m = _mod()
    cands = [_candidate(i) for i in range(3)]
    result = m.select_cards(_story_card(), cands, _sources(1))
    assert len(result.cards) == 4


def test_selection_represents_every_available_type():
    m = _mod()
    # 50 persons rank ahead of 1 org / 1 event / 1 document by discovery order.
    cands = [_candidate(i, type_="person") for i in range(50)]
    cands += [_candidate(50, type_="organization"), _candidate(51, type_="event"), _candidate(52, type_="document")]
    result = m.select_cards(_story_card(), cands, _sources(1))
    types = {c.type for c in result.cards[1:]}
    assert types == set(TYPES)
    assert len(result.cards) == 35


def test_selection_ranks_story_entities_then_source_count_then_discovery():
    m = _mod()
    cands = [
        _candidate(0, source_ids=("s0",)),                       # discovery only, 1 source
        _candidate(1, source_ids=("s0", "s1", "s2")),            # discovery only, 3 sources
        _candidate(2, source_ids=("s0",), story_index=1),        # story entity #2
        _candidate(3, source_ids=("s0",), story_index=0),        # story entity #1
    ]
    result = m.select_cards(_story_card(), cands, _sources(3))
    assert [c.id for c in result.cards] == ["story", "card-3", "card-2", "card-1", "card-0"]


def test_omits_second_card_with_same_normalized_title():
    m = _mod()
    cands = [
        _candidate(0, title="Acme Corp.", body="First distinct body about the company here."),
        _candidate(1, title="ACME CORP", body="Second distinct body about the company here."),
    ]
    result = m.select_cards(_story_card(), cands, _sources(1))
    assert [c.id for c in result.cards[1:]] == ["card-0"]


def test_omits_card_with_identical_normalized_body_of_40_plus_chars_without_merging_sources():
    m = _mod()
    body = "The same sixty character description repeated for two entities."
    assert len(body) >= 40
    cands = [
        _candidate(0, title="Alpha Person", body=body, source_ids=("s0",)),
        _candidate(1, title="Beta Person", body=body.upper() + "!!", source_ids=("s0",)),
    ]
    # Both cite the same single source, so card-0 wins on discovery order.
    # Body of candidate 1 normalises (case-fold + punctuation collapse) to the same text.
    result = m.select_cards(_story_card(), cands, _sources(1))
    kept = result.cards[1:]
    assert [c.id for c in kept] == ["card-0"]
    assert "card-1" not in [c.id for c in result.cards]
    assert kept[0].source_id == "s0"
    assert kept[0].additional_source_ids == []  # no source ids merged into card-0


def test_short_identical_bodies_are_not_deduplicated():
    m = _mod()
    cands = [
        _candidate(0, title="Alpha Person", body="person"),
        _candidate(1, title="Beta Person", body="person"),
    ]
    result = m.select_cards(_story_card(), cands, _sources(1))
    assert len(result.cards) == 3


def test_distinct_entities_sharing_a_source_are_both_kept():
    m = _mod()
    cands = [
        _candidate(0, title="Alpha Person", source_ids=("s1",)),
        _candidate(1, title="Beta Person", source_ids=("s1",)),
    ]
    result = m.select_cards(_story_card(), cands, _sources(2))
    assert {c.title for c in result.cards[1:]} == {"Alpha Person", "Beta Person"}


def test_candidate_without_resolvable_source_is_not_eligible():
    m = _mod()
    cands = [_candidate(0, source_ids=("missing",)), _candidate(1, source_ids=("s0",))]
    result = m.select_cards(_story_card(), cands, _sources(1))
    assert [c.id for c in result.cards[1:]] == ["card-1"]


def test_normalize_card_text_casefolds_and_collapses_punctuation():
    m = _mod()
    assert m.normalize_card_text("  Acme,  Corp. ") == m.normalize_card_text("ACME CORP")


@settings(max_examples=25, deadline=None)
@given(n=st.integers(min_value=0, max_value=80))
def test_property_output_size_is_min_35_and_1_plus_eligible(n):
    """**Validates: Requirements 2.3**"""
    m = _mod()
    cands = [_candidate(i, type_=TYPES[i % 4]) for i in range(n)]
    result = m.select_cards(_story_card(), cands, _sources(1))
    assert len(result.cards) == min(35, 1 + n)


# --------------------------------------------------------------------------
# Task 4: remaining property tests for select_cards (design "Property-Based Tests")
# --------------------------------------------------------------------------

_TITLE_POOL = ["Acme Corp", "ACME corp.", "Alice Smith", "alice  smith", "Bob Jones", "Globex", "Initech", "Umbrella"]
_BODY_POOL = [
    "short",
    "The very same long description shared by several different entities.",
    "THE VERY SAME LONG DESCRIPTION shared by several different entities!!",
    "",
]


@st.composite
def _candidate_lists(draw, max_size=70):
    n = draw(st.integers(min_value=0, max_value=max_size))
    cands = []
    for i in range(n):
        use_pool_title = draw(st.booleans())
        title = draw(st.sampled_from(_TITLE_POOL)) if use_pool_title else f"Unique Entity {i}"
        use_pool_body = draw(st.booleans())
        body = draw(st.sampled_from(_BODY_POOL)) if use_pool_body else f"Unique body text for entity number {i}, long enough."
        k = draw(st.integers(min_value=1, max_value=3))
        sids = tuple(f"s{j}" for j in range(k))
        story_index = draw(st.one_of(st.none(), st.integers(min_value=0, max_value=5)))
        cands.append(
            _candidate(
                i,
                title=title,
                body=body,
                type_=draw(st.sampled_from(TYPES)),
                source_ids=sids,
                story_index=story_index,
            )
        )
    return cands


@settings(max_examples=60, deadline=None)
@given(cands=_candidate_lists())
def test_property_selection_invariants(cands):
    """Story Card first; rank order; no duplicate titles/bodies; types present; no Source merging.

    **Validates: Requirements 2.3, 2.7, 3.12**
    """
    m = _mod()
    result = m.select_cards(_story_card(), cands, _sources(3))
    out = result.cards
    assert out[0].id == "story"
    assert len(out) <= m.MAX_CARDS

    kept = result.selected_candidates
    # Emission order is global rank order, so story entities precede the rest and
    # the rest are ordered by (-distinct_source_count, discovery_index).
    keys = [m.rank_key(c) for c in kept]
    assert keys == sorted(keys)

    # No two emitted Cards (including the Story Card) share a normalized title,
    # and no two with bodies >= 40 chars share a normalized body.
    titles = [m.normalize_card_text(c.title) for c in out]
    assert len(titles) == len(set(titles))
    bodies = [m.normalize_card_text(c.body) for c in out if len((c.body or "").strip()) >= m.BODY_DEDUPE_MIN_CHARS]
    assert len(bodies) == len(set(bodies))

    # Every retained Card cites only the Sources its own candidate cited.
    by_id = {c.card.id: c for c in cands}
    for card in out[1:]:
        own = set(by_id[card.id].source_ids)
        cited = {card.source_id, *card.additional_source_ids}
        assert cited <= own

    # Every type that survives dedupe is represented when slots permit (<= 34 types always fit).
    pool_types = {c.card.type for c in _dedupe_pool(m, cands)}
    assert pool_types <= {c.type for c in out[1:]}


def _dedupe_pool(m, cands):
    """Full result with an unbounded limit = the post-dedupe pool."""
    return m.select_cards(_story_card(), cands, _sources(3), limit=10_000).selected_candidates


@settings(max_examples=40, deadline=None)
@given(cands=_candidate_lists())
def test_property_exactly_34_non_story_when_pool_has_34_or_more(cands):
    """**Validates: Requirements 2.3**"""
    m = _mod()
    pool = _dedupe_pool(m, cands)
    result = m.select_cards(_story_card(), cands, _sources(3))
    assert len(result.cards) == 1 + min(34, len(pool))


@settings(max_examples=40, deadline=None)
@given(cands=_candidate_lists())
def test_property_selection_is_deterministic(cands):
    """**Validates: Requirements 2.3**"""
    m = _mod()
    a = m.select_cards(_story_card(), list(cands), _sources(3))
    b = m.select_cards(_story_card(), list(cands), _sources(3))
    assert [c.model_dump() for c in a.cards] == [c.model_dump() for c in b.cards]
