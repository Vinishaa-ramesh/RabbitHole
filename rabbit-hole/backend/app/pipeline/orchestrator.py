"""ResearchPipeline: orchestrates all pipeline steps and emits SSE events."""

from __future__ import annotations

import asyncio
import json
import logging
import re
import uuid
from collections.abc import AsyncGenerator

from app.models.schema import (
    Card,
    PipelineResult,
    SSEMessage,
    Source,
    StringLink,
    TurningPoint,
    RunnerUp,
)
from app.pipeline.article_fetcher import ArticleFetcher, ArticleFetchError
from app.pipeline.entity_extractor import EntityExtractor
from app.pipeline.relationship_builder import RelationshipBuilder
from app.pipeline.search_agent import SearchAgent
from app.pipeline.source_retriever import SourceRetriever
from app.pipeline.trail_builder import TrailBuilder
from app.pipeline.turning_point import TurningPointIdentifier

logger = logging.getLogger(__name__)

_URL_PATTERN = re.compile(r"^https?://", re.IGNORECASE)


def _is_url(text: str) -> bool:
    return bool(_URL_PATTERN.match(text.strip()))


def _encode_sse(type_: str, data) -> str:
    """Encode one SSE frame as a ``data: ...\n\n`` string."""
    if hasattr(data, "model_dump"):
        payload = data.model_dump()
    else:
        payload = data
    return f"data: {json.dumps({'type': type_, 'data': payload})}\n\n"


class ResearchPipeline:
    """Full research pipeline that streams typed SSE events."""

    def __init__(self, session_id: str | None = None) -> None:
        self.session_id = session_id or str(uuid.uuid4())
        self._fetcher = ArticleFetcher()
        self._extractor = EntityExtractor()
        self._search_agent = SearchAgent()
        self._source_retriever = SourceRetriever()
        self._relationship_builder = RelationshipBuilder()
        self._trail_builder = TrailBuilder()
        self._turning_point_id = TurningPointIdentifier()

    async def run(self, story_input: str) -> AsyncGenerator[str, None]:
        """Yield SSE-formatted event strings as the pipeline progresses.

        Each yielded string is a complete SSE frame ready to be sent to the
        client, e.g.::

            data: {"type": "pipeline.step", "data": {"step": "EntityExtractor"}}\\n\\n
        """
        try:
            # ── Step 1: Article fetch (URL only) ──────────────────────────
            if _is_url(story_input):
                yield _encode_sse("pipeline.step", {"step": "ArticleFetcher"})
                try:
                    story_text = await self._fetcher.fetch(story_input)
                except ArticleFetchError as exc:
                    yield _encode_sse(
                        "pipeline.error",
                        {
                            "message": (
                                "Could not read the article. "
                                f"Reason: {exc.reason}. "
                                "Please paste the article text directly."
                            )
                        },
                    )
                    return
            else:
                # Non-URL input bypasses ArticleFetcher entirely (Requirement 1.4).
                story_text = story_input

            # ── Step 2: Entity extraction ─────────────────────────────────
            yield _encode_sse("pipeline.step", {"step": "EntityExtractor"})
            entities = self._extractor.extract(story_text)

            # Emit the story card first so the board has something immediately.
            story_source = Source(
                id=str(uuid.uuid4()),
                url=story_input if _is_url(story_input) else "user-input",
                excerpt=story_text[:500],
            )
            story_card = Card(
                id=str(uuid.uuid4()),
                type="story",
                title="Original Story",
                body=story_text[:300],
                source_id=story_source.id,
            )
            yield _encode_sse("card.added", story_card)

            # ── Step 3: Search ────────────────────────────────────────────
            yield _encode_sse("pipeline.step", {"step": "SearchAgent"})
            search_results = self._search_agent.search(entities)

            # ── Step 4: Source retrieval ──────────────────────────────────
            yield _encode_sse("pipeline.step", {"step": "SourceRetriever"})
            sources = await self._source_retriever.retrieve(search_results)
            all_sources: list[Source] = [story_source, *sources]

            # Build entity → Card mappings.
            entity_name_to_card: dict[str, Card] = {}
            all_cards: list[Card] = [story_card]

            for entity in entities:
                # Find a source that mentions this entity by name.
                source_for_entity: Source | None = None
                for src in sources:
                    if entity.name.lower() in src.excerpt.lower():
                        source_for_entity = src
                        break
                if source_for_entity is None and sources:
                    source_for_entity = sources[0]
                if source_for_entity is None:
                    source_for_entity = story_source

                card_type = {
                    "person": "person",
                    "organization": "organization",
                    "place": "document",
                    "event": "event",
                }.get(entity.type, "document")

                card = Card(
                    id=str(uuid.uuid4()),
                    type=card_type,  # type: ignore[arg-type]
                    title=entity.name,
                    body=entity.context,
                    source_id=source_for_entity.id,
                )
                entity_name_to_card[entity.name] = card
                all_cards.append(card)
                yield _encode_sse("card.added", card)

            # ── Step 5: Relationship building ─────────────────────────────
            yield _encode_sse("pipeline.step", {"step": "RelationshipBuilder"})
            raw_links = await self._relationship_builder.build_links(
                entities, sources or [story_source]
            )

            # Resolve entity-name placeholders to actual Card ids.
            all_links: list[StringLink] = []
            for link in raw_links:
                src_card = entity_name_to_card.get(link.source_card_id)
                tgt_card = entity_name_to_card.get(link.target_card_id)
                if src_card and tgt_card:
                    resolved = link.model_copy(
                        update={
                            "source_card_id": src_card.id,
                            "target_card_id": tgt_card.id,
                        }
                    )
                    all_links.append(resolved)
                    yield _encode_sse("link.added", resolved)

            # ── Step 6: Trail building ────────────────────────────────────
            yield _encode_sse("pipeline.step", {"step": "TrailBuilder"})
            trail = await self._trail_builder.build(all_cards, all_sources)

            # ── Step 7: Turning point identification ──────────────────────
            yield _encode_sse("pipeline.step", {"step": "TurningPointIdentifier"})
            turning_point, runner_ups = await self._turning_point_id.identify(
                trail, all_cards, all_sources
            )

            # Mark the turning point card.
            for card in all_cards:
                if card.id == turning_point.card_id:
                    card.is_turning_point = True

            yield _encode_sse(
                "turning_point.identified",
                {
                    "turning_point": turning_point.model_dump(),
                    "runner_ups": [r.model_dump() for r in runner_ups],
                },
            )

            # ── Complete ─────────────────────────────────────────────────
            result = PipelineResult(
                session_id=self.session_id,
                cards=all_cards,
                links=all_links,
                sources=all_sources,
                trail=trail,
                turning_point=turning_point,
                runner_ups=runner_ups,
            )
            yield _encode_sse("pipeline.complete", result)

        except Exception as exc:  # noqa: BLE001
            logger.exception("Unhandled pipeline error")
            yield _encode_sse("pipeline.error", {"message": str(exc)})
