"""Pydantic models shared across the pipeline and API layer."""

from __future__ import annotations

from enum import Enum
from typing import Any, Literal

from pydantic import BaseModel, Field


class Source(BaseModel):
    id: str
    url: str
    excerpt: str  # max 500 chars — enforced at write time by SourceRetriever
    publication_date: str | None = None  # ISO 8601 date string


class RelationshipCategory(str, Enum):
    ORGANISATIONAL = "organisational"
    FINANCIAL = "financial"
    COMMUNICATION = "communication"
    LOCATION = "location"
    FAMILY = "family"
    OTHER = "other"


class CardImage(BaseModel):
    image_id: str  # served at /images/{image_id}
    kind: Literal["photo", "logo"]
    entity_name: str
    credit: str
    licence: str | None = None
    source_page_url: str
    origin_url: str  # original image URL (part of the Image_Credit)
    retrieved_at: str  # ISO 8601


ClaimClassification = Literal["fact", "allegation", "hypothesis", "unknown", "disputed"]


class CompetingAccount(BaseModel):
    """One source's account of a disputed claim (verbatim excerpt text)."""
    source_id: str  # FK → Source.id
    quote: str  # verbatim substring of that Source's excerpt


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
    image: CardImage | None = None
    # Further Sources (beyond ``source_id``) that name the same entity.
    additional_source_ids: list[str] = Field(default_factory=list)
    # Set to "disputed" when credible sources materially disagree; the
    # competing accounts are kept separate, each with its own source.
    claim_classification: ClaimClassification | None = None
    competing_accounts: list[CompetingAccount] = Field(default_factory=list)


class StringLink(BaseModel):
    id: str
    source_card_id: str
    target_card_id: str
    label: str
    source_id: str  # FK → Source.id
    is_user_guess: bool = False
    evidence_quote: str | None = None  # verbatim excerpt text supporting the link
    category: RelationshipCategory | None = None


class Note(BaseModel):
    id: str
    text: str
    created_at: str
    card_id: str | None = None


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
    notes: list[Note] = Field(default_factory=list)  # only populated by export flow


# ---------------------------------------------------------------------------
# SSE envelope
# ---------------------------------------------------------------------------


class SSEMessage(BaseModel):
    type: str
    data: Any
