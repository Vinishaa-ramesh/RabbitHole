"""Deterministic Card selection and content dedupe (refinements design §3).

Pure functions only: no I/O, no LLM, no network. Selection keeps the Story Card
first, ranks the rest, removes duplicate-content Cards without merging Source
references between distinct entities, and caps the result at ``MAX_CARDS``.
"""

from __future__ import annotations

import re
import unicodedata
from dataclasses import dataclass, field

from app.models.schema import Card, Source
from app.pipeline.entity_extractor import Entity

MAX_CARDS = 35  # includes the Story Card
BODY_DEDUPE_MIN_CHARS = 40  # measured on the trimmed raw body

_NON_ALNUM = re.compile(r"[\W_]+")


@dataclass(frozen=True)
class CardCandidate:
    entity: Entity
    card: Card
    source_ids: tuple[str, ...]
    story_index: int | None
    discovery_index: int


@dataclass
class SelectionResult:
    cards: list[Card]
    selected_candidates: list[CardCandidate] = field(default_factory=list)
    omitted_count: int = 0
    title_duplicate_count: int = 0
    body_duplicate_count: int = 0
    type_counts: dict[str, int] = field(default_factory=dict)


def normalize_card_text(value: str) -> str:
    """NFKC, case-fold, collapse non-alphanumeric runs to one space, trim.

    Used for duplicate detection only, never for display.
    """
    text = unicodedata.normalize("NFKC", value or "").casefold()
    text = _NON_ALNUM.sub(" ", text)
    return " ".join(text.split())


def rank_key(candidate: CardCandidate) -> tuple:
    """Story entities first (extraction order), then more distinct sources, then discovery order."""
    if candidate.story_index is not None:
        return (0, candidate.story_index)
    return (1, -len(set(candidate.source_ids)), candidate.discovery_index)


def _usable(source: Source | None) -> bool:
    return (
        source is not None
        and bool((source.url or "").strip())
        and bool((source.excerpt or "").strip())
    )


def _resolve(
    candidate: CardCandidate, sources_by_id: dict[str, Source]
) -> CardCandidate | None:
    """Keep only resolvable source ids; None when no citation remains."""
    kept: list[str] = []
    for sid in candidate.source_ids:
        if sid not in kept and _usable(sources_by_id.get(sid)):
            kept.append(sid)
    if not kept:
        return None
    if tuple(kept) == candidate.source_ids:
        return candidate
    card = candidate.card.model_copy(
        update={"source_id": kept[0], "additional_source_ids": kept[1:]}
    )
    return CardCandidate(
        entity=candidate.entity,
        card=card,
        source_ids=tuple(kept),
        story_index=candidate.story_index,
        discovery_index=candidate.discovery_index,
    )


def select_cards(
    story_card: Card,
    candidates: list[CardCandidate],
    sources_by_id: dict[str, Source],
    limit: int = MAX_CARDS,
) -> SelectionResult:
    eligible = [c for c in (_resolve(c, sources_by_id) for c in candidates) if c]
    eligible.sort(key=rank_key)  # stable

    seen_titles = {normalize_card_text(story_card.title)}
    story_body = (story_card.body or "").strip()
    seen_bodies: set[str] = set()
    if len(story_body) >= BODY_DEDUPE_MIN_CHARS:
        seen_bodies.add(normalize_card_text(story_body))

    deduped: list[CardCandidate] = []
    title_dups = body_dups = 0
    for cand in eligible:
        title_key = normalize_card_text(cand.card.title)
        if title_key in seen_titles:
            title_dups += 1
            continue
        body = (cand.card.body or "").strip()
        body_key = normalize_card_text(body) if len(body) >= BODY_DEDUPE_MIN_CHARS else None
        if body_key is not None and body_key in seen_bodies:
            body_dups += 1
            continue
        seen_titles.add(title_key)
        if body_key is not None:
            seen_bodies.add(body_key)
        deduped.append(cand)

    slots = max(limit - 1, 0)
    if len(deduped) <= slots:
        chosen = deduped
    else:
        first_by_type: dict[str, int] = {}
        for idx, cand in enumerate(deduped):
            first_by_type.setdefault(cand.card.type, idx)
        seeds = sorted(first_by_type.values())[:slots]
        picked = set(seeds)
        for idx in range(len(deduped)):
            if len(picked) >= slots:
                break
            picked.add(idx)
        chosen = [deduped[i] for i in sorted(picked)]

    type_counts: dict[str, int] = {}
    for cand in chosen:
        type_counts[cand.card.type] = type_counts.get(cand.card.type, 0) + 1
    return SelectionResult(
        cards=[story_card, *(c.card for c in chosen)],
        selected_candidates=chosen,
        omitted_count=len(candidates) - len(chosen),
        title_duplicate_count=title_dups,
        body_duplicate_count=body_dups,
        type_counts=type_counts,
    )
