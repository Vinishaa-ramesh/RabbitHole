"""Property test: strings require an explicit relationship statement (Property 4).

**Validates: Requirements 2.6, 8.2**
"""

from __future__ import annotations

import asyncio
import json
from types import SimpleNamespace

from hypothesis import given, settings
from hypothesis import strategies as st

from app.models.schema import Source
from app.pipeline.entity_extractor import Entity
from app.pipeline.relationship_builder import RelationshipBuilder


class _FakeCompletions:
    def __init__(self, payload: dict) -> None:
        self._payload = payload
        self.calls = 0

    async def create(self, **_kwargs):
        self.calls += 1
        msg = SimpleNamespace(content=json.dumps(self._payload))
        return SimpleNamespace(choices=[SimpleNamespace(message=msg)])


def _builder(payload: dict) -> tuple[RelationshipBuilder, _FakeCompletions]:
    builder = RelationshipBuilder(api_key="test-key")
    fake = _FakeCompletions(payload)
    builder._client = SimpleNamespace(chat=SimpleNamespace(completions=fake))
    return builder, fake


_names = st.text(alphabet=st.characters(whitelist_categories=("Lu", "Ll")), min_size=3, max_size=12)
_filler = st.text(alphabet=st.characters(whitelist_categories=("Ll",), whitelist_characters=" "), max_size=60)


@st.composite
def _pair_with_cooccurring_excerpt(draw):
    a = draw(_names)
    b = draw(_names.filter(lambda n: n.lower() != a.lower() and n.lower() not in a.lower() and a.lower() not in n.lower()))
    # Both names appear, but only joined by filler: no stated relationship.
    excerpt = f"{draw(_filler)} {a} {draw(_filler)} {b} {draw(_filler)}"[:500]
    # Truncation must not drop a name.
    if a.lower() not in excerpt.lower() or b.lower() not in excerpt.lower():
        excerpt = f"{a} {b}"
    return Entity(name=a, type="person", context="x"), Entity(name=b, type="person", context="y"), excerpt


def _run(builder, entities, sources):
    return asyncio.run(builder.build_links(entities, sources))


@settings(max_examples=50, deadline=None)
@given(data=_pair_with_cooccurring_excerpt())
def test_no_link_when_llm_finds_no_explicit_relationship(data):
    a, b, excerpt = data
    source = Source(id="s1", url="https://example.com/a", excerpt=excerpt)
    builder, fake = _builder({"has_relationship": False})
    assert _run(builder, [a, b], [source]) == []
    assert fake.calls == 1  # co-appearance reached the LLM, but produced no link


@settings(max_examples=50, deadline=None)
@given(data=_pair_with_cooccurring_excerpt(), fabricated=st.text(min_size=1, max_size=80).filter(lambda s: s.strip()))
def test_no_link_when_quote_is_not_verbatim_in_excerpt(data, fabricated):
    a, b, excerpt = data
    if fabricated in excerpt:
        return
    source = Source(id="s1", url="https://example.com/a", excerpt=excerpt)
    payload = {"has_relationship": True, "quoted_sentence": fabricated, "label": "works with"}
    builder, _ = _builder(payload)
    assert _run(builder, [a, b], [source]) == []


@settings(max_examples=50, deadline=None)
@given(data=_pair_with_cooccurring_excerpt(), missing=st.sampled_from([None, "", "   "]))
def test_no_link_when_relationship_claimed_without_quote(data, missing):
    a, b, excerpt = data
    source = Source(id="s1", url="https://example.com/a", excerpt=excerpt)
    payload = {"has_relationship": True, "label": "works with"}
    if missing is not None:
        payload["quoted_sentence"] = missing
    builder, _ = _builder(payload)
    assert _run(builder, [a, b], [source]) == []


def test_link_emitted_with_verbatim_quote_when_explicit_statement_exists():
    excerpt = "Alice Smith founded Acme Corp in 2010. The firm later moved."
    quote = "Alice Smith founded Acme Corp in 2010."
    source = Source(id="s1", url="https://example.com/a", excerpt=excerpt)
    a = Entity(name="Alice Smith", type="person", context="x")
    b = Entity(name="Acme Corp", type="organization", context="y")
    builder, _ = _builder({"has_relationship": True, "quoted_sentence": quote, "label": "founded"})
    links = _run(builder, [a, b], [source])
    assert len(links) == 1
    assert links[0].evidence_quote == quote
    assert links[0].evidence_quote in excerpt
    assert links[0].source_id == "s1"
    assert links[0].is_user_guess is False


def test_no_llm_call_or_link_when_entities_do_not_co_occur():
    source = Source(id="s1", url="https://example.com/a", excerpt="Only Alice appears here.")
    a = Entity(name="Alice", type="person", context="x")
    b = Entity(name="Bob", type="person", context="y")
    builder, fake = _builder({"has_relationship": True, "quoted_sentence": "Only Alice appears here."})
    assert _run(builder, [a, b], [source]) == []
    assert fake.calls == 0


# ---------------------------------------------------------------------------
# Relationship category (detective-board-redesign)
# **Validates: Requirements 6.6, 10.5, 10.6, 11.1, 11.10**
# ---------------------------------------------------------------------------

import logging  # noqa: E402

import pytest  # noqa: E402

from app.models.schema import RelationshipCategory, StringLink  # noqa: E402

_EXCERPT = "Alice Smith founded Acme Corp in 2010. The firm later moved."
_QUOTE = "Alice Smith founded Acme Corp in 2010."
_ALICE = Entity(name="Alice Smith", type="person", context="x")
_ACME = Entity(name="Acme Corp", type="organization", context="y")
_VALID = [c.value for c in RelationshipCategory]
_LOGGER_NAME = "app.pipeline.relationship_builder"


def _payload(**extra) -> dict:
    return {"has_relationship": True, "quoted_sentence": _QUOTE, "label": "founded", **extra}


def _one_link(payload: dict, **kwargs):
    source = Source(id="s1", url="https://example.com/a", excerpt=_EXCERPT)
    builder, _ = _builder(payload)
    links = asyncio.run(builder.build_links([_ALICE, _ACME], [source], **kwargs))
    assert len(links) == 1
    return links[0]


@pytest.mark.parametrize("value", _VALID)
def test_valid_category_passes_through(value):
    assert _one_link(_payload(category=value)).category == RelationshipCategory(value)


def test_missing_category_becomes_other():
    assert _one_link(_payload()).category == RelationshipCategory.OTHER


def test_null_category_becomes_other():
    assert _one_link(_payload(category=None)).category == RelationshipCategory.OTHER


def test_invalid_category_becomes_other():
    assert _one_link(_payload(category="romantic")).category == RelationshipCategory.OTHER


def test_legacy_string_link_without_category_loads_as_null():
    legacy = {
        "id": "l1", "source_card_id": "a", "target_card_id": "b",
        "label": "founded", "source_id": "s1", "is_user_guess": False,
    }
    assert StringLink(**legacy).category is None
    assert StringLink.model_validate_json(json.dumps(legacy)).category is None


def test_invalid_category_logs_required_fields_without_raw_value(caplog):
    secret = "ZZ-SECRET-INVALID-VALUE"
    with caplog.at_level(logging.WARNING, logger=_LOGGER_NAME):
        link = _one_link(_payload(category=secret), request_id="req-123", session_id="sess-456")
    assert link.category == RelationshipCategory.OTHER
    records = [r for r in caplog.records if "invalid_category" in r.getMessage()]
    assert len(records) == 1
    message = records[0].getMessage()
    assert "request_id=req-123" in message
    assert "session_id=sess-456" in message
    assert "stage=RelationshipBuilder" in message
    assert "error_category=invalid_category" in message
    assert secret not in message
    assert secret not in caplog.text


def test_valid_or_missing_category_does_not_log_invalid_category(caplog):
    with caplog.at_level(logging.WARNING, logger=_LOGGER_NAME):
        _one_link(_payload(category="financial"))
    assert "invalid_category" not in caplog.text


class _ListHandler(logging.Handler):
    def __init__(self) -> None:
        super().__init__(logging.WARNING)
        self.messages: list[str] = []

    def emit(self, record: logging.LogRecord) -> None:
        self.messages.append(record.getMessage())


_invalid_values = st.one_of(
    st.text(max_size=30).filter(lambda s: s.strip().lower() not in _VALID),
    st.integers(),
    st.booleans(),
    st.lists(st.text(max_size=5), max_size=3),
    st.dictionaries(st.text(max_size=5), st.text(max_size=5), max_size=2),
)
_labels = st.text(alphabet=st.characters(whitelist_categories=("Lu", "Ll")), min_size=1, max_size=40)


# Feature: detective-board-redesign, Property 7: Backend rewrites invalid categories to "other" without altering other StringLink fields
@settings(max_examples=100, deadline=None)
@given(invalid=_invalid_values, label=_labels)
def test_property_7_invalid_category_rewritten_to_other_other_fields_unchanged(invalid, label):
    """**Validates: Requirements 6.6, 10.5, 10.6, 11.10**"""
    handler = _ListHandler()
    lg = logging.getLogger(_LOGGER_NAME)
    lg.addHandler(handler)
    try:
        bad = _one_link(_payload(category=invalid, label=label), request_id="r", session_id="s")
    finally:
        lg.removeHandler(handler)
    baseline = _one_link(_payload(category="other", label=label))

    assert bad.category == RelationshipCategory.OTHER
    for field in ("source_card_id", "target_card_id", "label", "source_id", "is_user_guess", "evidence_quote"):
        assert getattr(bad, field) == getattr(baseline, field)
    # Invalid (non-null) values are logged, never with the raw value.
    if invalid is not None:
        assert any("error_category=invalid_category" in m for m in handler.messages)
        if isinstance(invalid, str) and len(invalid) >= 4:
            assert all(invalid not in m for m in handler.messages)


@st.composite
def _scenario(draw):
    a = draw(_names)
    b = draw(_names.filter(lambda n: n.lower() != a.lower() and n.lower() not in a.lower() and a.lower() not in n.lower()))
    cooccurs = draw(st.booleans())
    excerpt = f"{a} hired {b}." if cooccurs else f"Only {a} appears here."
    category = draw(st.one_of(st.none(), st.sampled_from(_VALID), _invalid_values))
    return a, b, excerpt, cooccurs, category


# Feature: detective-board-redesign, Property 8: Category is only assigned alongside an existing source
@settings(max_examples=100, deadline=None)
@given(sc=_scenario())
def test_property_8_category_only_assigned_with_existing_source(sc):
    """**Validates: Requirements 6.6, 11.1**"""
    a, b, excerpt, cooccurs, category = sc
    source = Source(id="s1", url="https://example.com/a", excerpt=excerpt)
    payload = {"has_relationship": True, "quoted_sentence": excerpt, "label": "hired"}
    if category is not None:
        payload["category"] = category
    builder, _ = _builder(payload)
    entities = [Entity(name=a, type="person", context="x"), Entity(name=b, type="person", context="y")]
    links = asyncio.run(builder.build_links(entities, [source]))

    if not cooccurs:
        assert links == []  # no source, so no link and no category
    for link in links:
        assert link.source_id == source.id
        assert link.evidence_quote and link.evidence_quote in source.excerpt
        assert link.category in set(RelationshipCategory)
    # Legacy links without a source-backed build never gain a category.
    assert all(link.category is not None for link in links)


# ---------------------------------------------------------------------------
# Refinement 1.4 - bounded concurrency and request dedupe (exploration tests)
# **Validates: Requirements 2.4**
# ---------------------------------------------------------------------------


class _SlowCompletions:
    """Fake LLM that records max in-flight calls and the user payloads seen."""

    def __init__(self, delay: float = 0.05) -> None:
        self.delay = delay
        self.active = 0
        self.max_active = 0
        self.calls = 0
        self.payloads: list[str] = []

    async def create(self, **kwargs):
        self.calls += 1
        self.active += 1
        self.max_active = max(self.max_active, self.active)
        self.payloads.append(kwargs["messages"][-1]["content"])
        await asyncio.sleep(self.delay)
        self.active -= 1
        msg = SimpleNamespace(content=json.dumps({"has_relationship": False}))
        return SimpleNamespace(choices=[SimpleNamespace(message=msg)])


def _slow_builder(delay: float = 0.05):
    builder = RelationshipBuilder(api_key="test-key")
    fake = _SlowCompletions(delay)
    builder._client = SimpleNamespace(chat=SimpleNamespace(completions=fake))
    return builder, fake


def test_relationship_calls_run_concurrently_within_bound_of_four():
    names = [f"Name{chr(97 + i)}x" for i in range(8)]
    entities = [Entity(name=n, type="person", context="x") for n in names]
    source = Source(id="s1", url="https://example.com/a", excerpt=" ".join(names))
    builder, fake = _slow_builder()
    asyncio.run(builder.build_links(entities, [source]))
    assert fake.calls == 13  # adjacent-pair window is unchanged
    assert 2 <= fake.max_active <= 4, f"max in-flight LLM calls: {fake.max_active}"


def test_identical_pair_payloads_issue_one_llm_call():
    a = Entity(name="Alpha", type="person", context="x")
    b = Entity(name="Bravo", type="person", context="y")
    source = Source(id="s1", url="https://example.com/a", excerpt="Alpha and Bravo appear here.")
    builder, fake = _slow_builder(0.0)
    # Pairs: (A,B) (A,A) (B,A) (B,B) (A,B) -> 4 distinct payloads, (A,B) repeats.
    asyncio.run(builder.build_links([a, b, a, b], [source]))
    assert fake.calls == len(set(fake.payloads)) == 4, fake.payloads


def test_concurrent_build_keeps_pair_order_and_verbatim_quote_check():
    excerpt = "Alice Smith founded Acme Corp in 2010. Bob Lee joined Acme Corp later."
    quotes = {"Alice Smith": "Alice Smith founded Acme Corp in 2010.", "Bob Lee": "Bob Lee joined Acme Corp later."}

    class _ByPair:
        async def create(self, **kwargs):
            content = kwargs["messages"][-1]["content"]
            await asyncio.sleep(0.05 if "Entity A: Alice Smith" in content else 0.0)
            who = "Alice Smith" if "Entity A: Alice Smith" in content else "Bob Lee"
            payload = {"has_relationship": True, "quoted_sentence": quotes[who], "label": "linked"}
            return SimpleNamespace(choices=[SimpleNamespace(message=SimpleNamespace(content=json.dumps(payload)))])

    builder = RelationshipBuilder(api_key="test-key")
    builder._client = SimpleNamespace(chat=SimpleNamespace(completions=_ByPair()))
    ents = [
        Entity(name="Alice Smith", type="person", context="x"),
        Entity(name="Bob Lee", type="person", context="x"),
        Entity(name="Acme Corp", type="organization", context="x"),
    ]
    links = asyncio.run(builder.build_links(ents, [Source(id="s1", url="https://example.com/a", excerpt=excerpt)]))
    assert [(l.source_card_id, l.target_card_id) for l in links] == [
        ("Alice Smith", "Bob Lee"), ("Alice Smith", "Acme Corp"), ("Bob Lee", "Acme Corp"),
    ]
    assert all(l.evidence_quote in excerpt for l in links)
