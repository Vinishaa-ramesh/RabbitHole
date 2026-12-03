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
