"""Integration test: SSE stream end-to-end (Requirements 3.2, 3.3).

Verifies that:
- POST /story/submit returns a session_id for valid input.
- GET /story/stream/{session_id} produces SSE frames.
- At least one frame carries type == "pipeline.step".

All LLM/search pipeline steps are mocked so no real API calls are made.
"""

from __future__ import annotations

import json
import uuid
from unittest.mock import AsyncMock, MagicMock, patch

import pytest
import httpx
from httpx import AsyncClient, ASGITransport

from app.main import app
from app.models.schema import Card, RunnerUp, Source, TurningPoint
from app.pipeline.entity_extractor import Entity


# ---------------------------------------------------------------------------
# Shared mock return values
# ---------------------------------------------------------------------------

_FAKE_SOURCE = Source(
    id=str(uuid.uuid4()),
    url="https://example.com/article",
    excerpt="A sample excerpt for testing purposes, no real content here.",
)

_FAKE_ENTITIES = [
    Entity(name="Alice", type="person", context="key figure in the story"),
]

_FAKE_TURNING_POINT_CARD_ID = str(uuid.uuid4())

_FAKE_TURNING_POINT = TurningPoint(
    card_id=_FAKE_TURNING_POINT_CARD_ID,
    explanation="This is a possible turning point where things could have gone differently.",
    source_id=_FAKE_SOURCE.id,
)


def _make_pipeline_patches():
    """Return a dict of patch targets → mock objects for all external pipeline steps."""
    return {
        "app.pipeline.entity_extractor.EntityExtractor.extract": MagicMock(
            return_value=_FAKE_ENTITIES
        ),
        "app.pipeline.search_agent.SearchAgent.search": MagicMock(
            return_value=[]
        ),
        "app.pipeline.source_retriever.SourceRetriever.retrieve": AsyncMock(
            return_value=[]
        ),
        "app.pipeline.relationship_builder.RelationshipBuilder.build_links": AsyncMock(
            return_value=[]
        ),
        "app.pipeline.trail_builder.TrailBuilder.build": AsyncMock(
            return_value=[]
        ),
        "app.pipeline.turning_point.TurningPointIdentifier.identify": AsyncMock(
            return_value=(_FAKE_TURNING_POINT, [])
        ),
    }


# ---------------------------------------------------------------------------
# Helpers
# ---------------------------------------------------------------------------

SAMPLE_STORY = (
    "On 14 March 2024, a fire broke out at a residential building in downtown "
    "Springfield. Emergency services were called but arrived after a significant delay."
)

assert len(SAMPLE_STORY.strip()) >= 50, "Sample story must be at least 50 chars"


def _parse_sse_frames(raw: str) -> list[dict]:
    """Parse raw SSE text into a list of parsed JSON dicts.

    Each SSE message looks like::

        data: {"type": "...", "data": {...}}\\n\\n
    """
    frames = []
    for line in raw.splitlines():
        line = line.strip()
        if line.startswith("data:"):
            payload = line[len("data:"):].strip()
            try:
                frames.append(json.loads(payload))
            except json.JSONDecodeError:
                pass  # ignore malformed frames
    return frames


# ---------------------------------------------------------------------------
# Tests
# ---------------------------------------------------------------------------


@pytest.mark.anyio
async def test_submit_returns_session_id():
    """POST /story/submit must return a non-empty session_id for valid input."""
    patches = _make_pipeline_patches()
    with (
        patch("app.pipeline.entity_extractor.EntityExtractor.extract", patches["app.pipeline.entity_extractor.EntityExtractor.extract"]),
        patch("app.pipeline.search_agent.SearchAgent.search", patches["app.pipeline.search_agent.SearchAgent.search"]),
        patch("app.pipeline.source_retriever.SourceRetriever.retrieve", patches["app.pipeline.source_retriever.SourceRetriever.retrieve"]),
        patch("app.pipeline.relationship_builder.RelationshipBuilder.build_links", patches["app.pipeline.relationship_builder.RelationshipBuilder.build_links"]),
        patch("app.pipeline.trail_builder.TrailBuilder.build", patches["app.pipeline.trail_builder.TrailBuilder.build"]),
        patch("app.pipeline.turning_point.TurningPointIdentifier.identify", patches["app.pipeline.turning_point.TurningPointIdentifier.identify"]),
    ):
        async with AsyncClient(
            transport=ASGITransport(app=app), base_url="http://test"
        ) as client:
            response = await client.post(
                "/story/submit", json={"story": SAMPLE_STORY}
            )

    assert response.status_code == 200
    body = response.json()
    assert "session_id" in body
    assert isinstance(body["session_id"], str)
    assert len(body["session_id"]) > 0


@pytest.mark.anyio
async def test_sse_stream_emits_pipeline_step_events():
    """GET /story/stream/{session_id} must stream at least one pipeline.step event.

    Validates Requirements 3.2 and 3.3.
    """
    patches = _make_pipeline_patches()
    with (
        patch("app.pipeline.entity_extractor.EntityExtractor.extract", patches["app.pipeline.entity_extractor.EntityExtractor.extract"]),
        patch("app.pipeline.search_agent.SearchAgent.search", patches["app.pipeline.search_agent.SearchAgent.search"]),
        patch("app.pipeline.source_retriever.SourceRetriever.retrieve", patches["app.pipeline.source_retriever.SourceRetriever.retrieve"]),
        patch("app.pipeline.relationship_builder.RelationshipBuilder.build_links", patches["app.pipeline.relationship_builder.RelationshipBuilder.build_links"]),
        patch("app.pipeline.trail_builder.TrailBuilder.build", patches["app.pipeline.trail_builder.TrailBuilder.build"]),
        patch("app.pipeline.turning_point.TurningPointIdentifier.identify", patches["app.pipeline.turning_point.TurningPointIdentifier.identify"]),
    ):
        async with AsyncClient(
            transport=ASGITransport(app=app), base_url="http://test"
        ) as client:
            # 1. Submit the story to get a session_id.
            submit_resp = await client.post(
                "/story/submit", json={"story": SAMPLE_STORY}
            )
            assert submit_resp.status_code == 200
            session_id = submit_resp.json()["session_id"]

            # 2. Open the SSE stream and collect all frames.
            async with client.stream("GET", f"/story/stream/{session_id}") as stream_resp:
                assert stream_resp.status_code == 200
                content_type = stream_resp.headers.get("content-type", "")
                assert "text/event-stream" in content_type

                raw_body = await stream_resp.aread()

    raw_text = raw_body.decode("utf-8")
    frames = _parse_sse_frames(raw_text)

    # 3. Every frame must be valid JSON with a "type" field.
    assert len(frames) > 0, "SSE stream returned no frames"
    for frame in frames:
        assert "type" in frame, f"Frame missing 'type' field: {frame}"

    # 4. At least one frame must have type == "pipeline.step".
    step_frames = [f for f in frames if f.get("type") == "pipeline.step"]
    assert len(step_frames) >= 1, (
        f"Expected at least one pipeline.step event, got types: "
        f"{[f.get('type') for f in frames]}"
    )


@pytest.mark.anyio
async def test_sse_stream_pipeline_step_events_have_step_field():
    """Each pipeline.step event must carry a non-empty 'step' field in its data."""
    patches = _make_pipeline_patches()
    with (
        patch("app.pipeline.entity_extractor.EntityExtractor.extract", patches["app.pipeline.entity_extractor.EntityExtractor.extract"]),
        patch("app.pipeline.search_agent.SearchAgent.search", patches["app.pipeline.search_agent.SearchAgent.search"]),
        patch("app.pipeline.source_retriever.SourceRetriever.retrieve", patches["app.pipeline.source_retriever.SourceRetriever.retrieve"]),
        patch("app.pipeline.relationship_builder.RelationshipBuilder.build_links", patches["app.pipeline.relationship_builder.RelationshipBuilder.build_links"]),
        patch("app.pipeline.trail_builder.TrailBuilder.build", patches["app.pipeline.trail_builder.TrailBuilder.build"]),
        patch("app.pipeline.turning_point.TurningPointIdentifier.identify", patches["app.pipeline.turning_point.TurningPointIdentifier.identify"]),
    ):
        async with AsyncClient(
            transport=ASGITransport(app=app), base_url="http://test"
        ) as client:
            submit_resp = await client.post(
                "/story/submit", json={"story": SAMPLE_STORY}
            )
            session_id = submit_resp.json()["session_id"]

            async with client.stream("GET", f"/story/stream/{session_id}") as stream_resp:
                raw_body = await stream_resp.aread()

    frames = _parse_sse_frames(raw_body.decode("utf-8"))
    step_frames = [f for f in frames if f.get("type") == "pipeline.step"]

    for frame in step_frames:
        step_value = frame.get("data", {}).get("step")
        assert step_value and isinstance(step_value, str), (
            f"pipeline.step frame missing or empty 'step' field: {frame}"
        )


@pytest.mark.anyio
async def test_sse_stream_unknown_session_emits_error():
    """Streaming an unknown session_id must yield a pipeline.error event."""
    async with AsyncClient(
        transport=ASGITransport(app=app), base_url="http://test"
    ) as client:
        async with client.stream("GET", "/story/stream/nonexistent-id") as stream_resp:
            assert stream_resp.status_code == 200
            raw_body = await stream_resp.aread()

    frames = _parse_sse_frames(raw_body.decode("utf-8"))
    assert len(frames) >= 1
    assert frames[0].get("type") == "pipeline.error"


@pytest.mark.anyio
async def test_sse_stream_caps_cards_at_35_and_complete_references_only_emitted_cards():
    """Many extracted entities: event types unchanged, Story Card first, <= 35 Cards,
    and pipeline.complete references only Cards that were emitted.

    **Validates: Requirements 2.3, 3.5**
    """
    many = [
        Entity(name=f"Zed{i:02d}", type="person" if i < 50 else "organization",
               context=f"Context sentence number {i} about Zed{i:02d} here.")
        for i in range(60)
    ]
    story = SAMPLE_STORY + " " + " ".join(e.name for e in many)
    patches = _make_pipeline_patches()
    with (
        patch("app.pipeline.entity_extractor.EntityExtractor.extract", MagicMock(return_value=many)),
        patch("app.pipeline.search_agent.SearchAgent.search", patches["app.pipeline.search_agent.SearchAgent.search"]),
        patch("app.pipeline.source_retriever.SourceRetriever.retrieve", patches["app.pipeline.source_retriever.SourceRetriever.retrieve"]),
        patch("app.pipeline.relationship_builder.RelationshipBuilder.build_links", patches["app.pipeline.relationship_builder.RelationshipBuilder.build_links"]),
        patch("app.pipeline.trail_builder.TrailBuilder.build", patches["app.pipeline.trail_builder.TrailBuilder.build"]),
        patch("app.pipeline.turning_point.TurningPointIdentifier.identify", patches["app.pipeline.turning_point.TurningPointIdentifier.identify"]),
        patch("app.pipeline.image_resolver.ImageResolver.resolve", AsyncMock(return_value=[])),
    ):
        async with AsyncClient(transport=ASGITransport(app=app), base_url="http://test") as client:
            submit = await client.post("/story/submit", json={"story": story})
            session_id = submit.json()["session_id"]
            async with client.stream("GET", f"/story/stream/{session_id}") as resp:
                raw = await resp.aread()

    frames = _parse_sse_frames(raw.decode("utf-8"))
    types = [f["type"] for f in frames]
    assert "pipeline.error" not in types
    assert types[-1] == "pipeline.complete"
    for required in ("pipeline.step", "card.added", "turning_point.identified", "pipeline.complete"):
        assert required in types

    added = [f["data"] for f in frames if f["type"] == "card.added"]
    assert added[0]["type"] == "story"
    assert len(added) <= 35

    complete = frames[-1]["data"]
    emitted_ids = {c["id"] for c in added}
    assert {c["id"] for c in complete["cards"]} == emitted_ids
    for link in complete["links"]:
        assert link["source_card_id"] in emitted_ids and link["target_card_id"] in emitted_ids
    assert set(complete["trail"]) <= emitted_ids
    assert complete["turning_point"]["card_id"] in emitted_ids
