"""Bug-condition exploration tests: pasted boilerplate is filtered before use (refinement 1.5).

Expected to FAIL on unfixed code: raw text reaches extraction, the Story Source
excerpt and the Story Card, and a banner-padded short paste starts a pipeline.

**Validates: Requirements 2.5, 3.7**
"""

from __future__ import annotations

import asyncio
import json
import os
from types import SimpleNamespace
from unittest.mock import AsyncMock, MagicMock, patch

import httpx
import pytest
from httpx import ASGITransport, AsyncClient

os.environ.setdefault("LLM_API_KEY", "test-key")
os.environ.setdefault("SEARCH_API_KEY", "test-key")

from app.main import app
from app.pipeline.entity_extractor import Entity
from app.pipeline.orchestrator import ResearchPipeline

BANNERS = "Advertisement\nWe use cookies to improve your experience. Accept all\n\n"
ARTICLE = "Alice Smith founded Acme Corp in 2010 and later moved to Paris."
SHORT_ARTICLE = "Alice Smith met Bob Jones in Paris on a quiet day okay"  # first 49 chars used


class _LLM:
    def __init__(self, content: str) -> None:
        self.chat = SimpleNamespace(completions=SimpleNamespace(create=AsyncMock(
            return_value=SimpleNamespace(choices=[SimpleNamespace(message=SimpleNamespace(content=content))])
        )))


def _run_pipeline(raw: str):
    extract = MagicMock(return_value=[Entity(name="Alice Smith", type="person", context="x")])

    async def go():
        pipe = ResearchPipeline(session_id="s")
        pipe._extractor.extract = extract
        pipe._search_agent.search = MagicMock(return_value=[])
        pipe._source_retriever.retrieve = AsyncMock(return_value=[])
        pipe._relationship_builder._client = _LLM("{}")
        pipe._trail_builder._client = _LLM("[]")
        pipe._turning_point_id._client = _LLM("{}")
        pipe._image_resolver.resolve = AsyncMock(return_value=[])
        return [f async for f in pipe.run(raw)]

    frames = [json.loads(f[len("data: "):]) for f in asyncio.run(go())]
    return frames, extract


def test_banners_are_removed_before_extraction_source_excerpt_and_story_card():
    frames, extract = _run_pipeline(BANNERS + ARTICLE)
    sent = extract.call_args_list[0][0][0]
    assert "Advertisement" not in sent and "cookies" not in sent.lower()
    assert ARTICLE in sent
    complete = frames[-1]["data"]
    story_card = next(c for c in complete["cards"] if c["type"] == "story")
    story_src = next(s for s in complete["sources"] if s["id"] == story_card["source_id"])
    assert "Advertisement" not in story_src["excerpt"]
    assert "Advertisement" not in (story_card["body"] or "")


def test_clean_text_reaches_extraction_unchanged():
    frames, extract = _run_pipeline(ARTICLE)
    assert extract.call_args_list[0][0][0] == ARTICLE


def test_pipeline_emits_single_error_when_filtered_text_under_50_chars():
    raw = BANNERS + SHORT_ARTICLE[:49]
    assert len(SHORT_ARTICLE[:49]) == 49
    frames, extract = _run_pipeline(raw)
    assert [f["type"] for f in frames] == ["pipeline.error"]
    assert extract.call_count == 0


@pytest.mark.asyncio
async def test_submit_rejects_filtered_short_text_with_existing_422_detail_and_no_pipeline():
    raw = BANNERS + SHORT_ARTICLE[:49]
    assert len(raw.strip()) >= 50  # passes the raw length check
    with patch("app.routers.story._run_pipeline", new=AsyncMock()) as run_mock:
        async with AsyncClient(transport=ASGITransport(app=app), base_url="http://test") as client:
            resp = await client.post("/story/submit", json={"story": raw})
    assert resp.status_code == 422
    assert resp.json()["detail"] == "Input is too short. Please provide at least 50 characters."
    run_mock.assert_not_called()


@pytest.mark.asyncio
async def test_submit_accepts_clean_text_and_starts_pipeline():
    with patch("app.routers.story._run_pipeline", new=AsyncMock()) as run_mock:
        async with AsyncClient(transport=ASGITransport(app=app), base_url="http://test") as client:
            resp = await client.post("/story/submit", json={"story": ARTICLE})
            await asyncio.sleep(0)
    assert resp.status_code == 200
    assert run_mock.called
