"""TurningPointIdentifier: identify the turning point and runner-ups from the trail."""

from __future__ import annotations

import json
import logging
import os

from groq import AsyncGroq

from app.models.schema import Card, RunnerUp, Source, TurningPoint

logger = logging.getLogger(__name__)

# Terms that must never appear in turning point explanations.
FORBIDDEN_TERMS = [
    "guilty", "guilt", "blame", "blameworthy",
    "suspect", "criminal", "responsible for", "at fault",
]

_SYSTEM_PROMPT = """\
You are an investigative journalism assistant. \
Given a trail of events (a chronologically ordered list of event cards) and their source excerpts, \
identify the single most significant "possible turning point" — the moment where a different \
action could plausibly have prevented the incident. \
Also identify up to two runner-up candidates. \

IMPORTANT language rules:
- Always use the phrase "possible turning point".
- Use factual, neutral language only.
- Never use the words: guilty, guilt, blame, blameworthy, suspect, criminal, "responsible for", "at fault".
- Do not imply criminality or moral culpability.

Return ONLY a JSON object:
{
  "turning_point": {
    "card_id": "<card id>",
    "explanation": "<explanation using neutral language and citing the source>",
    "source_id": "<source id>"
  },
  "runner_ups": [
    {
      "card_id": "<card id>",
      "explanation": "<brief explanation>",
      "source_id": "<source id>"
    }
  ]
}
runner_ups must have 0, 1, or 2 entries.\
"""


_WITHHELD_EXPLANATION = (
    "Possible turning point selected from the trail. The generated explanation "
    "was withheld because it did not meet the neutral-language requirements."
)


def contains_forbidden_language(text: str) -> bool:
    lower = text.lower()
    return any(term in lower for term in FORBIDDEN_TERMS)


def _valid_source_id(source_id: str, card: Card | None, sources: list[Source]) -> str:
    """Return a source id that exists in ``sources`` (never invent one)."""
    ids = {s.id for s in sources}
    if source_id in ids:
        return source_id
    if card is not None and card.source_id in ids:
        return card.source_id
    return sources[0].id if sources else source_id


class TurningPointIdentifier:
    def __init__(self, api_key: str | None = None) -> None:
        self._client = AsyncGroq(api_key=api_key or os.environ["LLM_API_KEY"])

    async def identify(
        self,
        trail: list[str],
        cards: list[Card],
        sources: list[Source],
    ) -> tuple[TurningPoint, list[RunnerUp]]:
        card_map = {c.id: c for c in cards}
        source_map = {s.id: s for s in sources}

        trail_data = []
        for card_id in trail:
            card = card_map.get(card_id)
            if not card:
                continue
            source = source_map.get(card.source_id)
            trail_data.append({
                "id": card.id,
                "title": card.title,
                "date": card.date,
                "body": card.body,
                "excerpt": source.excerpt if source else "",
                "source_id": card.source_id,
            })

        try:
            response = await self._client.chat.completions.create(
                model="openai/gpt-oss-20b",
                messages=[
                    {"role": "system", "content": _SYSTEM_PROMPT},
                    {"role": "user", "content": json.dumps(trail_data)},
                ],
                temperature=0.3,
                max_tokens=1024,
            )
            raw = response.choices[0].message.content or "{}"
            raw = raw.strip()
            if raw.startswith("```"):
                raw = raw.split("```")[1]
                if raw.startswith("json"):
                    raw = raw[4:]
            data: dict = json.loads(raw)

            tp_data = data.get("turning_point", {})
            tp_card_id = tp_data.get("card_id", "")
            if tp_card_id not in card_map:
                tp_card_id = trail[0] if trail else ""
            tp_explanation = (tp_data.get("explanation") or "").strip()
            if not tp_explanation or contains_forbidden_language(tp_explanation):
                tp_explanation = _WITHHELD_EXPLANATION
            turning_point = TurningPoint(
                card_id=tp_card_id,
                explanation=tp_explanation,
                source_id=_valid_source_id(
                    tp_data.get("source_id", ""), card_map.get(tp_card_id), sources
                ),
            )

            runner_ups: list[RunnerUp] = []
            for ru in data.get("runner_ups", []):
                ru_card_id = ru.get("card_id", "")
                ru_explanation = (ru.get("explanation") or "").strip()
                if (
                    ru_card_id not in card_map
                    or ru_card_id == tp_card_id
                    or not ru_explanation
                    or contains_forbidden_language(ru_explanation)
                ):
                    continue  # drop unusable / non-neutral runner-ups
                runner_ups.append(
                    RunnerUp(
                        card_id=ru_card_id,
                        explanation=ru_explanation,
                        source_id=_valid_source_id(
                            ru.get("source_id", ""), card_map.get(ru_card_id), sources
                        ),
                    )
                )
                if len(runner_ups) == 2:
                    break

            return turning_point, runner_ups

        except Exception as exc:  # noqa: BLE001
            logger.error("TurningPointIdentifier failed: %s", exc)
            # Return minimal valid result using the first trail card.
            first_id = trail[0] if trail else ""
            first_card = card_map.get(first_id)
            source_id = _valid_source_id("", first_card, sources)
            return (
                TurningPoint(
                    card_id=first_id,
                    explanation="Analysis could not be completed.",
                    source_id=source_id,
                ),
                [],
            )
