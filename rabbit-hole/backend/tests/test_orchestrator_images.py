"""ImageResolver step in the pipeline orchestrator (network fully mocked)."""

from __future__ import annotations

import asyncio
import json
import os
from types import SimpleNamespace
from unittest.mock import AsyncMock, MagicMock

os.environ.setdefault("LLM_API_KEY", "test-key")
os.environ.setdefault("SEARCH_API_KEY", "test-key")

from app.models.schema import CardImage
from app.pipeline.image_resolver import ResolvedImage
from app.pipeline.orchestrator import ResearchPipeline
from app.services.image_store import get_image_store

STORY = "Travis Kelce played at Madison Square Garden. " * 3


class _LLM:
    def __init__(self, content: str) -> None:
        self.chat = SimpleNamespace(completions=SimpleNamespace(create=AsyncMock(
            return_value=SimpleNamespace(choices=[SimpleNamespace(message=SimpleNamespace(content=content))])
        )))


def _run(resolve) -> list[dict]:
    async def go():
        pipe = ResearchPipeline(session_id="s")
        client = MagicMock()
        client.chat.completions.create.return_value = SimpleNamespace(
            choices=[SimpleNamespace(message=SimpleNamespace(content=json.dumps(
                [{"name": "Travis Kelce", "type": "person", "context": "p"}])))]
        )
        pipe._extractor._client = client
        pipe._search_agent.search = MagicMock(return_value=[])
        pipe._source_retriever.retrieve = AsyncMock(return_value=[])
        pipe._relationship_builder._client = _LLM("{}")
        pipe._trail_builder._client = _LLM("[]")
        pipe._turning_point_id._client = _LLM("{}")
        pipe._image_resolver.resolve = resolve
        return [f async for f in pipe.run(STORY)]

    return [json.loads(f[len("data: "):]) for f in asyncio.run(go())]


def _image(image_id: str) -> CardImage:
    return CardImage(
        image_id=image_id, kind="photo", entity_name="Travis Kelce", credit="A / Wikimedia Commons",
        licence="CC BY", source_page_url="https://en.wikipedia.org/wiki/Travis_Kelce",
        origin_url="https://upload.wikimedia.org/x.jpg", retrieved_at="2024-01-01T00:00:00+00:00",
    )


def test_resolved_image_is_stored_emitted_and_in_result():
    async def resolve(cards, entities, sources, **kw):
        card = next(c for c in cards if c.title == "Travis Kelce")
        assert kw["session_id"] == "s" and kw["request_id"]
        return [ResolvedImage(card_id=card.id, image=_image("img-orch-1"), content=b"\xff\xd8bytes", content_type="image/jpeg")]

    frames = _run(resolve)
    types = [f["type"] for f in frames]
    assert {"type": "pipeline.step", "data": {"step": "ImageResolver"}} in frames
    assert types.count("card.image") == 1
    event = next(f for f in frames if f["type"] == "card.image")["data"]
    assert event["image"]["image_id"] == "img-orch-1"
    stored = get_image_store().get("img-orch-1")
    assert stored is not None and stored.content == b"\xff\xd8bytes" and stored.content_type == "image/jpeg"
    result = frames[-1]["data"]
    assert types[-1] == "pipeline.complete"
    card = next(c for c in result["cards"] if c["id"] == event["card_id"])
    assert card["image"]["image_id"] == "img-orch-1"


def test_resolver_failure_is_isolated():
    frames = _run(AsyncMock(side_effect=RuntimeError("boom")))
    types = [f["type"] for f in frames]
    assert "pipeline.error" not in types and types[-1] == "pipeline.complete"
    assert "card.image" not in types
    assert all(c.get("image") is None for c in frames[-1]["data"]["cards"])


def test_unknown_card_id_is_ignored():
    stray = ResolvedImage(card_id="nope", image=_image("img-orch-2"), content=b"x", content_type="image/png")
    frames = _run(AsyncMock(return_value=[stray]))
    assert "card.image" not in [f["type"] for f in frames]
    assert get_image_store().get("img-orch-2") is None
