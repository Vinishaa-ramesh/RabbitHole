"""RelationshipBuilder: use the LLM to identify explicit entity relationships."""

from __future__ import annotations

import json
import logging
import os
import uuid

from groq import AsyncGroq

from app.models.schema import Source, StringLink
from app.pipeline.entity_extractor import Entity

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
  "label": "<short relationship label, max 8 words>"
}
If has_relationship is false, omit quoted_sentence and label.\
"""


class RelationshipBuilder:
    def __init__(self, api_key: str | None = None) -> None:
        self._client = AsyncGroq(api_key=api_key or os.environ["LLM_API_KEY"])

    async def build_links(
        self,
        entities: list[Entity],
        sources: list[Source],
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
                excerpt_lower = source.excerpt.lower()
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

            try:
                response = await self._client.chat.completions.create(
                    model="openai/gpt-oss-20b",
                    messages=[
                        {"role": "system", "content": _SYSTEM_PROMPT},
                        {"role": "user", "content": user_message},
                    ],
                    temperature=0.1,
                    max_tokens=256,
                )
                raw = response.choices[0].message.content or "{}"
                raw = raw.strip()
                if raw.startswith("```"):
                    raw = raw.split("```")[1]
                    if raw.startswith("json"):
                        raw = raw[4:]
                data: dict = json.loads(raw)

                quote = data.get("quoted_sentence")
                # Model output is not evidence: the quote must appear verbatim
                # in the retrieved excerpt, otherwise no link is emitted.
                if (
                    data.get("has_relationship") is True
                    and isinstance(quote, str)
                    and quote.strip()
                    and quote in relevant_source.excerpt
                ):
                    # Build placeholder card ids from entity names for now;
                    # the orchestrator will reconcile with actual Card ids.
                    links.append(
                        StringLink(
                            id=str(uuid.uuid4()),
                            source_card_id=entity_a.name,  # resolved by orchestrator
                            target_card_id=entity_b.name,  # resolved by orchestrator
                            label=data.get("label", "related to"),
                            source_id=relevant_source.id,
                            is_user_guess=False,
                            evidence_quote=quote,
                        )
                    )
            except Exception as exc:  # noqa: BLE001
                logger.warning("RelationshipBuilder failed for %r / %r: %s", entity_a.name, entity_b.name, exc)

        return links
