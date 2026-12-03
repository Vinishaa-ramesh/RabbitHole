"""EntityExtractor: use the LLM to identify named entities in story text."""

from __future__ import annotations

import json
import logging
import os

from groq import Groq
from pydantic import BaseModel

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


class EntityExtractor:
    def __init__(self, api_key: str | None = None) -> None:
        self._client = Groq(api_key=api_key or os.environ["LLM_API_KEY"])

    def extract(self, story_text: str) -> list[Entity]:
        """Extract named entities from story text using the Groq LLM.

        Returns a list of Entity objects (person, organization, place, event).
        """
        response = self._client.chat.completions.create(
            model="openai/gpt-oss-20b",
            messages=[
                {"role": "system", "content": _SYSTEM_PROMPT},
                {"role": "user", "content": story_text},
            ],
            temperature=0.2,
            max_tokens=1024,
        )
        raw = response.choices[0].message.content or "[]"
        # Strip markdown code fences if present.
        raw = raw.strip()
        if raw.startswith("```"):
            raw = raw.split("```")[1]
            if raw.startswith("json"):
                raw = raw[4:]
        try:
            entities_data: list[dict] = json.loads(raw)
        except json.JSONDecodeError:
            logger.warning("EntityExtractor: failed to parse LLM response as JSON; returning empty list")
            return []
        return [Entity(**item) for item in entities_data]
