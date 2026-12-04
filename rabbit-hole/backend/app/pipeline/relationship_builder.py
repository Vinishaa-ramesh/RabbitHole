"""RelationshipBuilder: use the LLM to identify explicit entity relationships."""

from __future__ import annotations

import logging
import os
import uuid

from groq import AsyncGroq

from app.models.schema import RelationshipCategory, Source, StringLink
from app.pipeline.entity_extractor import Entity
from app.pipeline.llm_json import chat_json

logger = logging.getLogger(__name__)

_SYSTEM_PROMPT = """\
You are a relationship extraction assistant. \
Given two named entities and a source excerpt, determine whether the excerpt \
contains an explicit stated relationship between them. \
A relationship must be directly expressed in a quoted sentence from the excerpt — \
do NOT infer relationships from two names appearing in the same article. \
Return a JSON object:
{
  "has_relationship": true | false,
  "quoted_sentence": "<exact sentence from excerpt>",
  "label": "<short relationship label, max 8 words>",
  "category": "organisational" | "financial" | "communication" | "location" | "family" | "other"
}
Choose the single category that best describes the stated relationship; \
use "other" if none fits. \
If has_relationship is false, omit quoted_sentence, label and category. \
Return valid JSON only: escape any double quotes inside string values as \\".\
"""


def _resolve_category(
    value: object, *, request_id: str | None, session_id: str | None
) -> RelationshipCategory:
    """Map model output to a valid category; missing or invalid becomes ``other``.

    The raw value is never logged: it is model output and may echo source text.
    """
    if value is None:
        return RelationshipCategory.OTHER
    if isinstance(value, str):
        try:
            return RelationshipCategory(value.strip().lower())
        except ValueError:
            pass
    logger.warning(
        "relationship_category_rewritten request_id=%s session_id=%s "
        "stage=RelationshipBuilder error_category=invalid_category",
        request_id or "unknown", session_id or "unknown",
    )
    return RelationshipCategory.OTHER


class RelationshipBuilder:
    def __init__(self, api_key: str | None = None) -> None:
        self._client = AsyncGroq(api_key=api_key or os.environ["LLM_API_KEY"])

    async def build_links(
        self,
        entities: list[Entity],
        sources: list[Source],
        *,
        request_id: str | None = None,
        session_id: str | None = None,
    ) -> list[StringLink]:
        """Return StringLink objects for entity pairs with an explicit relationship."""
        links: list[StringLink] = []
        # Avoid too many LLM calls — only check adjacent entity pairs.
        pairs = [
            (entities[i], entities[j])
            for i in range(len(entities))
            for j in range(i + 1, min(i + 3, len(entities)))
        ]

        for entity_a, entity_b in pairs:
            # Find the most relevant source excerpt for this pair.
            relevant_source: Source | None = None
            for source in sources:
                excerpt_lower = (source.excerpt or "").lower()
                if entity_a.name.lower() in excerpt_lower and entity_b.name.lower() in excerpt_lower:
                    relevant_source = source
                    break

            if relevant_source is None:
                continue

            user_message = (
                f"Entity A: {entity_a.name}\n"
                f"Entity B: {entity_b.name}\n"
                f"Excerpt: {relevant_source.excerpt}"
            )

            data = await chat_json(
                self._client,
                stage="RelationshipBuilder",
                messages=[
                    {"role": "system", "content": _SYSTEM_PROMPT},
                    {"role": "user", "content": user_message},
                ],
                expected=dict,
                max_tokens=1024,  # reasoning models spend tokens before the JSON
                temperature=0.1,
                lenient_keys=["has_relationship", "quoted_sentence", "label", "category"],
            )
            if data is None:
                logger.warning(
                    "RelationshipBuilder: no usable LLM output for pair; skipping "
                    "(entity_a_len=%d entity_b_len=%d)",
                    len(entity_a.name), len(entity_b.name),
                )
                continue

            quote = data.get("quoted_sentence")
            label = data.get("label")
            if not isinstance(label, str) or not label.strip():
                label = "related to"
            # Model output is not evidence: the quote must appear verbatim
            # in the retrieved excerpt, otherwise no link is emitted.
            if (
                data.get("has_relationship") is True
                and isinstance(quote, str)
                and quote.strip()
                and quote in relevant_source.excerpt
            ):
                # Placeholder card ids are entity names; the orchestrator
                # reconciles them with actual Card ids.
                category = _resolve_category(
                    data.get("category"), request_id=request_id, session_id=session_id
                )
                links.append(
                    StringLink(
                        id=str(uuid.uuid4()),
                        source_card_id=entity_a.name,
                        target_card_id=entity_b.name,
                        label=label.strip()[:80],
                        source_id=relevant_source.id,
                        is_user_guess=False,
                        evidence_quote=quote,
                        category=category,
                    )
                )

        return links
