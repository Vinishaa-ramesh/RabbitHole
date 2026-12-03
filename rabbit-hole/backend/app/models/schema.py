"""Pydantic models shared across the pipeline and API layer."""

from __future__ import annotations

from typing import Any, Literal

from pydantic import BaseModel, Field


class Source(BaseModel):
    id: str
    url: str
    excerpt: str  # max 500 chars — enforced at write time by SourceRetriever
    publication_date: str | None = None  # ISO 8601 date string


class Card(BaseModel):
    id: str
    type: Literal[
        "story", "person", "organization",
        "event", "quote", "document", "question",
    ]
    title: str
    body: str | None = None
    date: str | None = None  # ISO 8601 — event date or publication date
    source_id: str  # FK → Source.id
    is_turning_point: bool = False
    is_ghost: bool = False  # True while in pending/unconfirmed state


class StringLink(BaseModel):
    id: str
    source_card_id: str
    target_card_id: str
    label: str
    source_id: str  # FK → Source.id
    is_user_guess: bool = False
    evidence_quote: str | None = None  # verbatim excerpt text supporting the link


class TurningPoint(BaseModel):
    card_id: str
    explanation: str
    source_id: str


class RunnerUp(BaseModel):
    card_id: str
    explanation: str
    source_id: str


class PipelineResult(BaseModel):
    session_id: str
    cards: list[Card]
    links: list[StringLink]
    sources: list[Source]
    trail: list[str]  # ordered list of Card.id
    turning_point: TurningPoint
    runner_ups: list[RunnerUp] = Field(default_factory=list)  # len 0–2


# ---------------------------------------------------------------------------
# SSE envelope
# ---------------------------------------------------------------------------


class SSEMessage(BaseModel):
    type: str
    data: Any
