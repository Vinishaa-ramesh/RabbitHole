"""Story router: submit a story and stream pipeline events."""

from __future__ import annotations

import asyncio
import uuid
from collections import defaultdict
from typing import AsyncGenerator

from fastapi import APIRouter, HTTPException
from fastapi.responses import StreamingResponse
from pydantic import BaseModel

from app.pipeline.orchestrator import ResearchPipeline
from app.pipeline.text_clean import filter_story_text, is_url_input

router = APIRouter()

# In-memory session store: session_id → list of SSE frames (or the generator).
# Using a simple asyncio.Queue per session for thread-safe streaming.
_session_queues: dict[str, asyncio.Queue] = {}
_session_inputs: dict[str, str] = {}


class SubmitRequest(BaseModel):
    story: str


class SubmitResponse(BaseModel):
    session_id: str


@router.post("/submit", response_model=SubmitResponse)
async def submit_story(body: SubmitRequest) -> SubmitResponse:
    """Validate input, create a session, and return the session id.

    Validation happens here (server-side) in addition to client-side validation.
    """
    text = body.story.strip()
    if not text:
        raise HTTPException(status_code=422, detail="Input is empty.")
    if len(text) < 50:
        raise HTTPException(
            status_code=422,
            detail="Input is too short. Please provide at least 50 characters.",
        )

    if not is_url_input(text) and len(filter_story_text(text).strip()) < 50:
        raise HTTPException(
            status_code=422,
            detail="Input is too short. Please provide at least 50 characters.",
        )
    session_id = str(uuid.uuid4())
    _session_inputs[session_id] = body.story

    # Pre-create the queue so the client can connect before the pipeline starts.
    queue: asyncio.Queue = asyncio.Queue()
    _session_queues[session_id] = queue

    # Start the pipeline in the background.
    asyncio.create_task(_run_pipeline(session_id, body.story, queue))

    return SubmitResponse(session_id=session_id)


async def _run_pipeline(session_id: str, story: str, queue: asyncio.Queue) -> None:
    pipeline = ResearchPipeline(session_id=session_id)
    async for frame in pipeline.run(story):
        await queue.put(frame)
    await queue.put(None)  # sentinel


async def _stream_events(session_id: str) -> AsyncGenerator[str, None]:
    queue = _session_queues.get(session_id)
    if queue is None:
        yield 'data: {"type":"pipeline.error","data":{"message":"Session not found."}}\n\n'
        return

    while True:
        frame = await queue.get()
        if frame is None:
            break
        yield frame


@router.get("/stream/{session_id}")
async def stream_story(session_id: str) -> StreamingResponse:
    """Open an SSE stream for the given session."""
    return StreamingResponse(
        _stream_events(session_id),
        media_type="text/event-stream",
        headers={
            "Cache-Control": "no-cache",
            "X-Accel-Buffering": "no",
        },
    )


@router.post("/dig-deeper")
async def dig_deeper(body: dict) -> dict:
    """Trigger additional research on a specific card's entity."""
    # Minimal stub — returns a ghost card indicator.
    # Full implementation would re-run a subset of the pipeline.
    return {"status": "queued", "card_id": body.get("card_id")}
