"""Disputed-claim check: conflicting sources are kept separate (LLM mocked)."""
from __future__ import annotations
import json
import os
from types import SimpleNamespace
from unittest.mock import AsyncMock

os.environ.setdefault("LLM_API_KEY", "test-key")
os.environ.setdefault("SEARCH_API_KEY", "test-key")

from app.models.schema import Card, Source
from app.pipeline.entity_extractor import Entity
from tests.test_orchestrator_sources import STORY, _LLM, _cards, _run

S1 = Source(id="s1", url="https://a.example/1", excerpt="Alice Smith resigned in May.")
S2 = Source(id="s2", url="https://a.example/2", excerpt="Alice Smith was dismissed in June.")


def _extract(text):
    return [Entity(name="Alice Smith", type="person", context="x")]


def test_conflict_marks_card_disputed_with_separate_verbatim_accounts():
    reply = json.dumps({"conflict": True, "accounts": [
        {"source_id": "s1", "quote": "resigned in May"},
        {"source_id": "s2", "quote": "dismissed in June"},
    ]})
    card = _cards(_run([S1, S2], _extract, 2, dispute=reply))["Alice Smith"]
    assert card["claim_classification"] == "disputed"
    assert [(a["source_id"], a["quote"]) for a in card["competing_accounts"]] == [
        ("s1", "resigned in May"), ("s2", "dismissed in June")]
    assert card["additional_source_ids"] == ["s1", "s2"]
    assert card["body"] == "x"  # excerpts not merged into body


def test_no_conflict_leaves_classification_unchanged():
    card = _cards(_run([S1, S2], _extract, 2))["Alice Smith"]
    assert card["claim_classification"] is None
    assert card["competing_accounts"] == []


def test_fabricated_quote_is_not_accepted_as_dispute():
    reply = json.dumps({"conflict": True, "accounts": [
        {"source_id": "s1", "quote": "resigned in May"},
        {"source_id": "s2", "quote": "never said this"},
    ]})
    card = _cards(_run([S1, S2], _extract, 2, dispute=reply))["Alice Smith"]
    assert card["claim_classification"] is None


def test_llm_failure_is_treated_as_no_conflict():
    from app.pipeline.orchestrator import ResearchPipeline
    import asyncio
    pipe = ResearchPipeline(session_id="s")
    pipe._dispute_client = SimpleNamespace(chat=SimpleNamespace(completions=SimpleNamespace(
        create=AsyncMock(side_effect=RuntimeError("boom")))))
    card = Card(id="c", type="person", title="Alice Smith", source_id="s1",
                additional_source_ids=["s2"])
    asyncio.run(pipe._check_dispute(card, {"s1": S1, "s2": S2}))
    assert card.claim_classification is None and card.competing_accounts == []


def test_single_source_card_skips_llm():
    from app.pipeline.orchestrator import ResearchPipeline
    import asyncio
    pipe = ResearchPipeline(session_id="s")
    pipe._dispute_client = _LLM('{"conflict": true}')
    card = Card(id="c", type="person", title="A", source_id="s1")
    asyncio.run(pipe._check_dispute(card, {"s1": S1}))
    pipe._dispute_client.chat.completions.create.assert_not_called()
    assert card.claim_classification is None
