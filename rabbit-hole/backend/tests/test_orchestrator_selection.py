"""Bug-condition exploration tests: orchestrator card cap, dedupe, referential closure.

Expected to FAIL on unfixed code (it emits one Card per merged entity).
All external calls are mocked.

**Validates: Requirements 2.3, 2.7, 3.5**
"""

from __future__ import annotations

import asyncio
import json
import os
from types import SimpleNamespace
from unittest.mock import AsyncMock, MagicMock

os.environ.setdefault("LLM_API_KEY", "test-key")
os.environ.setdefault("SEARCH_API_KEY", "test-key")

from app.models.schema import Source, TurningPoint
from app.pipeline.entity_extractor import Entity
from app.pipeline.orchestrator import ResearchPipeline

ENTITY_TYPES = ["person", "organization", "place", "event"]
CARD_TYPES = {"person", "organization", "document", "event"}  # "place" maps to document


class _LLM:
    def __init__(self, content: str) -> None:
        self.chat = SimpleNamespace(completions=SimpleNamespace(create=AsyncMock(
            return_value=SimpleNamespace(choices=[SimpleNamespace(message=SimpleNamespace(content=content))])
        )))


def _frames(story: str, extract, sources: list[Source] | None = None) -> list[dict]:
    sources = sources or []
    seen = {}

    async def trail(cards, srcs):
        seen["trail_cards"] = [c.id for c in cards]
        return [c.id for c in cards]

    async def tp(trail_ids, cards, srcs):
        seen["tp_cards"] = [c.id for c in cards]
        return TurningPoint(card_id=cards[-1].id, explanation="possible", source_id=srcs[0].id), []

    async def go():
        pipe = ResearchPipeline(session_id="s")
        pipe._extractor.extract = MagicMock(side_effect=extract)
        pipe._search_agent.search = MagicMock(return_value=[object()] * len(sources))
        pipe._source_retriever.retrieve = AsyncMock(return_value=sources)
        pipe._dispute_client = _LLM('{"conflict": false}')
        # Every co-occurring pair "has a relationship" quoting the story prefix.
        pipe._relationship_builder._client = _LLM(json.dumps({
            "has_relationship": True, "quoted_sentence": story[:20], "label": "linked",
        }))
        pipe._trail_builder.build = trail
        pipe._turning_point_id.identify = tp
        pipe._image_resolver.resolve = AsyncMock(return_value=[])
        return [f async for f in pipe.run(story)]

    raw = asyncio.run(go())
    out = [json.loads(f[len("data: "):]) for f in raw]
    out.append({"type": "_seen", "data": seen})
    return out


def _split(frames):
    seen = frames[-1]["data"]
    frames = frames[:-1]
    return frames, seen


def _many_entities(n: int) -> tuple[str, list[Entity]]:
    # 50 persons first, then organizations / places / events, so rank order alone
    # would fill 35 slots with persons only.
    ents: list[Entity] = []
    for i in range(n):
        if i < 50:
            t = "person"
        else:
            t = ENTITY_TYPES[1 + (i % 3)]
        ents.append(Entity(name=f"Zed{i:02d}", type=t, context=f"Context sentence number {i} about Zed{i:02d} here."))
    story = " ".join(e.name for e in ents) + " were all mentioned in this long story text."
    return story, ents


def test_sixty_entities_emit_exactly_35_cards_with_type_mix_and_closed_references():
    story, ents = _many_entities(60)
    frames, seen = _split(_frames(story, lambda text: ents))
    added = [f for f in frames if f["type"] == "card.added"]
    complete = frames[-1]
    assert complete["type"] == "pipeline.complete"
    cards = complete["data"]["cards"]
    assert len(added) == 35, f"card.added events: {len(added)}"
    assert len(cards) == 35, f"pipeline.complete cards: {len(cards)}"
    assert cards[0]["type"] == "story"
    assert CARD_TYPES <= {c["type"] for c in cards[1:]}

    ids = {c["id"] for c in cards}
    assert {f["data"]["id"] for f in added} == ids
    for link in complete["data"]["links"]:
        assert link["source_card_id"] in ids and link["target_card_id"] in ids
    assert set(complete["data"]["trail"]) <= ids
    assert complete["data"]["turning_point"]["card_id"] in ids
    for r in complete["data"]["runner_ups"]:
        assert r["card_id"] in ids
    # Downstream stages only ever saw retained Cards.
    assert len(seen["trail_cards"]) <= 35
    assert len(seen["tp_cards"]) <= 35


def test_three_eligible_entities_emit_four_cards_without_padding():
    story, ents = _many_entities(3)
    frames, _ = _split(_frames(story, lambda text: ents))
    assert len(frames[-1]["data"]["cards"]) == 4


def test_punctuation_variant_titles_yield_one_card():
    story = "Acme Corp. and ACME CORP are the same company in this long story text."
    ents = [
        Entity(name="Acme Corp.", type="organization", context="First distinct description of the firm here."),
        Entity(name="ACME CORP", type="organization", context="Second distinct description of the firm here."),
    ]
    frames, _ = _split(_frames(story, lambda text: ents))
    titles = [c["title"] for c in frames[-1]["data"]["cards"] if c["type"] != "story"]
    assert len(titles) == 1, titles


def test_identical_60_char_bodies_yield_one_card_and_sources_are_not_copied():
    body = "The same sixty character description repeated for two people."
    story = "Alpha Person met Beta Person in this long story text about them."
    ents = [
        Entity(name="Alpha Person", type="person", context=body),
        Entity(name="Beta Person", type="person", context=body),
    ]
    # A discovered source naming only the lower-ranked entity.
    s1 = Source(id="s1", url="https://a.example/1", excerpt="Beta Person was seen again.")

    def extract(text):
        return ents if text == story else []

    frames, _ = _split(_frames(story, extract, sources=[s1]))
    kept = [c for c in frames[-1]["data"]["cards"] if c["type"] != "story"]
    assert [c["title"] for c in kept] == ["Alpha Person"]
    assert "s1" not in kept[0]["additional_source_ids"]


def test_entities_that_only_share_a_source_are_both_kept():
    story = "Alpha Person met Beta Person in this long story text about them."
    ents = [
        Entity(name="Alpha Person", type="person", context="Alpha is described by a first unique sentence."),
        Entity(name="Beta Person", type="person", context="Beta is described by a second unique sentence."),
    ]
    s1 = Source(id="s1", url="https://a.example/1", excerpt="Alpha Person and Beta Person spoke.")

    def extract(text):
        return ents if text == story else []

    frames, _ = _split(_frames(story, extract, sources=[s1]))
    kept = {c["title"]: c for c in frames[-1]["data"]["cards"] if c["type"] != "story"}
    assert set(kept) == {"Alpha Person", "Beta Person"}
    for c in kept.values():
        assert "s1" in c["additional_source_ids"]


# --- Task 4: referential-closure property over arbitrary candidate counts ------

from hypothesis import HealthCheck, given, settings
from hypothesis import strategies as st


@settings(max_examples=8, deadline=None, suppress_health_check=[HealthCheck.too_slow])
@given(n=st.integers(min_value=0, max_value=70))
def test_property_every_reference_resolves_to_a_retained_card_or_source(n):
    """**Validates: Requirements 2.3, 3.5**"""
    story, ents = _many_entities(n)
    story += " Additional padding sentence so the story is long enough."
    story_src = Source(id="s1", url="https://a.example/1", excerpt=story[:200])
    frames, _ = _split(_frames(story, lambda text: ents, sources=[story_src]))
    complete = frames[-1]
    assert complete["type"] == "pipeline.complete"
    data = complete["data"]
    cards = data["cards"]
    assert len(cards) == min(35, 1 + n)
    card_ids = {c["id"] for c in cards}
    source_ids = {s["id"] for s in data["sources"]}
    for c in cards:
        assert c["source_id"] in source_ids
        assert set(c["additional_source_ids"]) <= source_ids
    for link in data["links"]:
        assert link["source_card_id"] in card_ids and link["target_card_id"] in card_ids
        assert link["source_id"] in source_ids
    assert set(data["trail"]) <= card_ids
    assert data["turning_point"]["card_id"] in card_ids
    assert data["turning_point"]["source_id"] in source_ids
    for r in data["runner_ups"]:
        assert r["card_id"] in card_ids
    added = {f["data"]["id"] for f in frames if f["type"] == "card.added"}
    assert added == card_ids
