"""TurningPointIdentifier: identify the turning point and runner-ups from the trail."""

from __future__ import annotations

import json
import logging
import os

from groq import AsyncGroq

from app.models.schema import Card, RunnerUp, Source, TurningPoint
from app.pipeline.llm_json import chat_json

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


def _as_dict(value: object) -> dict:
    """Return ``value`` if it is a dict, else an empty dict (None-safe)."""
    return value if isinstance(value, dict) else {}


def _as_str(value: object) -> str:
    return value.strip() if isinstance(value, str) else ""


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

        # Only keep trail ids that resolve to real cards; fall back to the
        # card list so an empty/invalid trail still yields a valid result.
        valid_trail = [cid for cid in (trail or []) if cid in card_map]
        candidate_ids = valid_trail or [c.id for c in cards]

        trail_data = []
        for card_id in candidate_ids:
            card = card_map[card_id]
            source = source_map.get(card.source_id)
            trail_data.append({
                "id": card.id,
                "title": card.title[:200],
                "date": card.date,
                "body": (card.body or "")[:500],
                "excerpt": ((source.excerpt if source else "") or "")[:500],
                "source_id": card.source_id,
            })

        if not trail_data:
            logger.warning("TurningPointIdentifier: no cards to analyse; using fallback")
            return self._fallback(candidate_ids, card_map, sources), []

        data = await chat_json(
            self._client,
            stage="TurningPointIdentifier",
            messages=[
                {"role": "system", "content": _SYSTEM_PROMPT},
                {"role": "user", "content": json.dumps(trail_data)},
            ],
            expected=dict,
            max_tokens=2048,  # reasoning models spend tokens before the JSON
            temperature=0.3,
        )
        if data is None:
            logger.warning("TurningPointIdentifier: no usable LLM output; using fallback")
            return self._fallback(candidate_ids, card_map, sources), []

        try:
            return self._build_result(data, candidate_ids, card_map, sources)
        except Exception as exc:  # noqa: BLE001 - never break downstream stages
            logger.error(
                "TurningPointIdentifier: could not interpret LLM output "
                "category=invalid_structure error=%s", type(exc).__name__,
            )
            return self._fallback(candidate_ids, card_map, sources), []

    def _build_result(
        self,
        data: dict,
        candidate_ids: list[str],
        card_map: dict[str, Card],
        sources: list[Source],
    ) -> tuple[TurningPoint, list[RunnerUp]]:
        # ``turning_point`` may be missing, null, or the wrong type.
        tp_data = _as_dict(data.get("turning_point"))
        tp_card_id = tp_data.get("card_id")
        if not isinstance(tp_card_id, str) or tp_card_id not in card_map:
            tp_card_id = candidate_ids[0]
        tp_explanation = _as_str(tp_data.get("explanation"))
        if not tp_explanation or contains_forbidden_language(tp_explanation):
            tp_explanation = _WITHHELD_EXPLANATION
        turning_point = TurningPoint(
            card_id=tp_card_id,
            explanation=tp_explanation,
            source_id=_valid_source_id(
                _as_str(tp_data.get("source_id")), card_map.get(tp_card_id), sources
            ),
        )

        raw_runner_ups = data.get("runner_ups")
        if not isinstance(raw_runner_ups, list):
            raw_runner_ups = []

        runner_ups: list[RunnerUp] = []
        seen: set[str] = {tp_card_id}
        for item in raw_runner_ups:
            ru = _as_dict(item)  # items may be null / strings
            ru_card_id = ru.get("card_id")
            ru_explanation = _as_str(ru.get("explanation"))
            if (
                not isinstance(ru_card_id, str)
                or ru_card_id not in card_map
                or ru_card_id in seen
                or not ru_explanation
                or contains_forbidden_language(ru_explanation)
            ):
                continue  # drop unusable / non-neutral runner-ups
            seen.add(ru_card_id)
            runner_ups.append(
                RunnerUp(
                    card_id=ru_card_id,
                    explanation=ru_explanation,
                    source_id=_valid_source_id(
                        _as_str(ru.get("source_id")), card_map.get(ru_card_id), sources
                    ),
                )
            )
            if len(runner_ups) == 2:
                break

        return turning_point, runner_ups

    @staticmethod
    def _fallback(
        candidate_ids: list[str],
        card_map: dict[str, Card],
        sources: list[Source],
    ) -> TurningPoint:
        """Minimal valid result that makes no causal claim."""
        first_id = candidate_ids[0] if candidate_ids else ""
        source_id = _valid_source_id("", card_map.get(first_id), sources)
        return TurningPoint(
            card_id=first_id,
            explanation="Analysis could not be completed.",
            source_id=source_id,
        )
