"""Multi-source card derivation in the orchestrator (all external calls mocked)."""

from __future__ import annotations

import asyncio
import json
import os
from types import SimpleNamespace
from unittest.mock import AsyncMock, MagicMock

os.environ.setdefault("LLM_API_KEY", "test-key")
os.environ.setdefault("SEARCH_API_KEY", "test-key")

from app.models.schema import Source
from app.pipeline.entity_extractor import Entity
from app.pipeline.orchestrator import ResearchPipeline

STORY = "Alice Smith met Bob Jones in Paris. " * 3


class _LLM:
    def __init__(self, content: str) -> None:
        self.chat = SimpleNamespace(completions=SimpleNamespace(create=AsyncMock(
            return_value=SimpleNamespace(choices=[SimpleNamespace(message=SimpleNamespace(content=content))])
        )))


def _run(sources: list[Source], extract, n_results: int = 0, dispute: str = '{"conflict": false}') -> list[dict]:
    async def go():
        pipe = ResearchPipeline(session_id="s")
        pipe._extractor.extract = MagicMock(side_effect=extract)
        pipe._search_agent.search = MagicMock(return_value=[object()] * n_results)
        pipe._source_retriever.retrieve = AsyncMock(return_value=sources)
        pipe._dispute_client = _LLM(dispute)
        pipe._relationship_builder._client = _LLM("{}")
        pipe._trail_builder._client = _LLM("[]")
        pipe._turning_point_id._client = _LLM("{}")
        pipe._image_resolver.resolve = AsyncMock(return_value=[])
        return [f async for f in pipe.run(STORY)]

    return [json.loads(f[len("data: "):]) for f in asyncio.run(go())]


def _cards(frames):
    return {c["title"]: c for c in frames[-1]["data"]["cards"]}


def test_entity_only_in_discovered_source_gets_card_citing_it():
    s1 = Source(id="s1", url="https://a.example/1", excerpt="Carol White chaired the Acme Board.")

    def extract(text):
        if text == STORY:
            return [Entity(name="Alice Smith", type="person", context="x")]
        return [Entity(name="Carol White", type="person", context="chair")]

    cards = _cards(_run([s1], extract, n_results=1))
    assert cards["Carol White"]["source_id"] == "s1"
    assert cards["Carol White"]["additional_source_ids"] == []


def test_entity_named_in_several_sources_is_one_card_story_first():
    s1 = Source(id="s1", url="https://a.example/1", excerpt="Alice Smith spoke.")
    s2 = Source(id="s2", url="https://a.example/2", excerpt="ALICE  smith left.")

    def extract(text):
        return [Entity(name="Alice Smith", type="person", context="x")]

    frames = _run([s1, s2], extract, n_results=2)
    titles = [c["title"] for c in frames[-1]["data"]["cards"]]
    assert titles.count("Alice Smith") == 1
    card = _cards(frames)["Alice Smith"]
    story_id = next(c for c in frames[-1]["data"]["cards"] if c["type"] == "story")["source_id"]
    assert card["source_id"] == story_id
    assert card["additional_source_ids"] == ["s1", "s2"]
    assert not any(f["type"] == "pipeline.message" for f in frames)


def test_unsupported_entity_in_source_is_discarded():
    s1 = Source(id="s1", url="https://a.example/1", excerpt="Nothing relevant here.")

    def extract(text):
        if text == STORY:
            return []
        return [Entity(name="Invented Person", type="person", context="x")]

    assert "Invented Person" not in _cards(_run([s1], extract, n_results=1))


def test_one_source_extraction_failure_is_skipped():
    s1 = Source(id="s1", url="https://a.example/1", excerpt="Boom here.")
    s2 = Source(id="s2", url="https://a.example/2", excerpt="Dave Lee arrived.")

    def extract(text):
        if text == STORY:
            return []
        if text == s1.excerpt:
            raise RuntimeError("llm down")
        return [Entity(name="Dave Lee", type="person", context="x")]

    frames = _run([s1, s2], extract, n_results=2)
    assert frames[-1]["type"] == "pipeline.complete"
    assert _cards(frames)["Dave Lee"]["source_id"] == "s2"


def test_no_sources_emits_message_and_story_only_cards():
    def extract(text):
        return [Entity(name="Alice Smith", type="person", context="x")]

    frames = _run([], extract, n_results=3)
    msg = next(f for f in frames if f["type"] == "pipeline.message")["data"]
    assert msg == {"message": "No further sources were retrieved.", "failed_or_empty_count": 3}
    assert "Alice Smith" in _cards(frames)
