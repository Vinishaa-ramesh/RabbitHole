"""TrailBuilder: order event cards chronologically using the LLM."""

from __future__ import annotations

import json
import logging
import os

from groq import AsyncGroq

from app.models.schema import Card, Source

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
            {"id": c.id, "title": c.title, "date": c.date}
            for c in event_cards
        ]

        try:
            response = await self._client.chat.completions.create(
                model="openai/gpt-oss-20b",
                messages=[
                    {"role": "system", "content": _SYSTEM_PROMPT},
                    {"role": "user", "content": json.dumps(card_summaries)},
                ],
                temperature=0.0,
                max_tokens=512,
            )
            raw = response.choices[0].message.content or "[]"
            raw = raw.strip()
            if raw.startswith("```"):
                raw = raw.split("```")[1]
                if raw.startswith("json"):
                    raw = raw[4:]
            trail: list[str] = json.loads(raw)
            # Validate that returned ids actually exist.
            valid_ids = {c.id for c in event_cards}
            return [cid for cid in trail if cid in valid_ids]
        except Exception as exc:  # noqa: BLE001
            logger.warning("TrailBuilder failed: %s — using insertion order", exc)
            return [c.id for c in event_cards]
