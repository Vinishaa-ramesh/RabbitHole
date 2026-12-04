"""TrailBuilder: order event cards chronologically using the LLM."""

from __future__ import annotations

import json
import logging
import os

from groq import AsyncGroq

from app.models.schema import Card, Source
from app.pipeline.llm_json import chat_json

logger = logging.getLogger(__name__)

_SYSTEM_PROMPT = """\
You are a timeline assistant. \
Given a list of event cards (each with an id, title, and date), \
order them chronologically from the oldest event to the most recent incident date. \
Return ONLY a JSON array of the card ids in chronological order. \
If a card has no date, place it at the end of the trail.\
"""


def apply_source_dates(cards: list[Card], sources: list[Source]) -> None:
    """Set each event card's ``date`` to its source's ``publication_date`` (in place).

    The LLM never supplies dates; this keeps the date traceable to the source.
    """
    pub = {s.id: s.publication_date for s in sources}
    for c in cards:
        if c.type == "event":
            c.date = pub.get(c.source_id)


class TrailBuilder:
    def __init__(self, api_key: str | None = None) -> None:
        self._client = AsyncGroq(api_key=api_key or os.environ["LLM_API_KEY"])

    async def build(
        self, cards: list[Card], sources: list[Source] | None = None
    ) -> list[str]:
        """Return an ordered list of Card ids (oldest → incident date)."""
        if sources is not None:
            apply_source_dates(cards, sources)
        event_cards = [c for c in cards if c.type == "event"]
        if not event_cards:
            # Fall back to all cards if no event cards exist.
            event_cards = cards

        card_summaries = [
            {"id": c.id, "title": c.title[:200], "date": c.date}
            for c in event_cards
        ]

        data = await chat_json(
            self._client,
            stage="TrailBuilder",
            messages=[
                {"role": "system", "content": _SYSTEM_PROMPT},
                {"role": "user", "content": json.dumps(card_summaries)},
            ],
            expected=list,
            max_tokens=1024,
            temperature=0.0,
        )
        insertion_order = [c.id for c in event_cards]
        if data is None:
            logger.warning("TrailBuilder: no usable LLM output; using insertion order")
            return insertion_order

        # Keep only real, unique ids (ignores null/non-string items), then
        # append any card the model omitted so no card silently drops off.
        valid_ids = set(insertion_order)
        ordered: list[str] = []
        for cid in data:
            if isinstance(cid, str) and cid in valid_ids and cid not in ordered:
                ordered.append(cid)
        ordered.extend(cid for cid in insertion_order if cid not in ordered)
        return ordered
