"""EntityExtractor: use the LLM to identify named entities in story text."""

from __future__ import annotations

import logging
import os

from groq import Groq
from pydantic import BaseModel

from app.pipeline.llm_json import extract_json, message_content

logger = logging.getLogger(__name__)


class Entity(BaseModel):
    name: str
    type: str  # "person" | "organization" | "place" | "event"
    context: str  # brief phrase describing the entity's role in the story


_SYSTEM_PROMPT = """\
You are a named-entity extraction assistant. \
Given a news story, extract the most important named entities. \
Return ONLY a JSON array of objects with keys: name, type, context. \
Valid types are: person, organization, place, event. \
Limit your response to the 10 most relevant entities. \
Do not include any commentary outside the JSON array.\
"""


_ATTEMPTS = 3
STORY_PROMPT_MAX_CHARS = 12_000


class EntityExtractor:
    def __init__(self, api_key: str | None = None) -> None:
        self._client = Groq(api_key=api_key or os.environ["LLM_API_KEY"])

    def extract(self, story_text: str) -> list[Entity]:
        """Extract named entities from story text using the Groq LLM.

        Returns a list of Entity objects (person, organization, place, event).
        """
        data = None
        for attempt in range(1, _ATTEMPTS + 1):
            try:
                response = self._client.chat.completions.create(
                    model="openai/gpt-oss-20b",
                    messages=[
                        {"role": "system", "content": _SYSTEM_PROMPT},
                        {"role": "user", "content": story_text[:STORY_PROMPT_MAX_CHARS]},
                    ],
                    temperature=0.2,
                    max_tokens=4096,  # reasoning models spend tokens before the JSON
                    reasoning_effort="low",
                )
            except Exception as exc:  # noqa: BLE001
                logger.warning(
                    "llm_call_failed stage=EntityExtractor attempt=%d category=api_error error=%s",
                    attempt, type(exc).__name__,
                )
                continue

            raw = message_content(response)
            data = extract_json(raw, list)
            if data is None and isinstance(raw, str):
                # Some models wrap the array: {"entities": [...]}.
                wrapped = extract_json(raw, dict)
                if wrapped:
                    data = next((v for v in wrapped.values() if isinstance(v, list)), None)
            if data is not None:
                break
            try:
                finish = response.choices[0].finish_reason
            except (AttributeError, IndexError, TypeError):
                finish = None
            logger.warning(
                "llm_bad_response stage=EntityExtractor attempt=%d category=%s finish_reason=%s",
                attempt, "empty" if not raw else "malformed_json", finish,
            )
        if data is None:
            logger.warning("EntityExtractor: no usable LLM output; returning empty list")
            return []

        entities: list[Entity] = []
        for item in data:
            if not isinstance(item, dict):
                continue
            name = item.get("name")
            if not isinstance(name, str) or not name.strip():
                continue
            etype = item.get("type")
            context = item.get("context")
            try:
                entities.append(
                    Entity(
                        name=name.strip(),
                        type=etype.strip().lower() if isinstance(etype, str) and etype.strip() else "unknown",
                        context=context.strip() if isinstance(context, str) else "",
                    )
                )
            except Exception:  # noqa: BLE001
                logger.warning("EntityExtractor: dropped an invalid entity item")
        return entities
