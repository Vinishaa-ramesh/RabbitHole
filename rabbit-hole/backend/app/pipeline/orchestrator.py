"""ResearchPipeline: orchestrates all pipeline steps and emits SSE events."""

from __future__ import annotations

import asyncio
import json
import logging
import os
import uuid
from collections.abc import AsyncGenerator
from dataclasses import dataclass, field

from groq import AsyncGroq
from app.models.schema import (
    Card,
    CompetingAccount,
    PipelineResult,
    SSEMessage,
    Source,
    StringLink,
    TurningPoint,
    RunnerUp,
)
from app.pipeline.article_fetcher import ArticleFetcher, ArticleFetchError
from app.pipeline.card_selection import MAX_CARDS, CardCandidate, select_cards
from app.pipeline.entity_extractor import Entity, EntityExtractor
from app.pipeline.llm_json import chat_json
from app.pipeline.image_resolver import ImageResolutionStats, ImageResolver, normalise_title
from app.pipeline.relationship_builder import RelationshipBuilder
from app.pipeline.request_dedupe import RequestDeduper, fingerprint
from app.pipeline.search_agent import SearchAgent
from app.pipeline.source_retriever import SourceRetriever
from app.pipeline.text_clean import filter_story_text, is_url_input
from app.pipeline.trail_builder import TrailBuilder
from app.services.image_store import get_image_store
from app.pipeline.turning_point import TurningPointIdentifier

logger = logging.getLogger(__name__)

SEARCH_BATCH_SIZE = 4  # entities searched per round
MAX_FETCH_URLS = 20  # hard cap on pages fetched per run
LLM_CONCURRENCY = 4  # shared by every LLM stage in one pipeline run
_TITLE_MAX = 200
_EXCERPT_MAX = 500
_CONTEXT_MAX = 500
_DISPUTE_PROMPT = """\
You compare what different sources say about the same named entity. \
Decide whether two or more of the excerpts make materially contradictory \
factual assertions about it. Differences in emphasis or detail are NOT conflicts. \
Return a JSON object:
{"conflict": true | false,
 "accounts": [{"source_id": "<id>", "quote": "<verbatim text copied from that source's excerpt>"}]}
When conflict is true, give one account per conflicting source, each quote copied \
exactly from that source's excerpt. Use only the excerpts provided.\
"""


@dataclass
class _Merged:
    entity: Entity
    source_ids: list[str] = field(default_factory=list)
    story_index: int | None = None
    discovery_index: int = 0


MIN_STORY_CHARS = 50
MIN_STORY_MESSAGE = "Input is too short. Please provide at least 50 characters."


def _is_url(text: str) -> bool:
    return is_url_input(text)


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
        self._request_id = str(uuid.uuid4())
        self._fetcher = ArticleFetcher()
        self._extractor = EntityExtractor()
        self._search_agent = SearchAgent()
        self._source_retriever = SourceRetriever()
        self._image_resolver = ImageResolver()
        self._dispute_client = None
        self._relationship_builder = RelationshipBuilder()
        self._trail_builder = TrailBuilder()
        self._turning_point_id = TurningPointIdentifier()

    def _log_stage_failure(self, stage: str, exc: Exception) -> None:
        """Log a stage failure without content; the pipeline continues."""
        logger.error(
            "pipeline_stage_failed session_id=%s stage=%s category=%s error=%s",
            self.session_id, stage, type(exc).__name__, exc,
        )

    def _log_unsupported_citation(self, stage: str) -> None:
        """Log a discarded unsupported citation; never includes source text."""
        logger.warning(
            "pipeline_unsupported_citation request_id=%s session_id=%s stage=%s "
            "error_category=unsupported_citation",
            self._request_id, self.session_id, stage,
        )

    async def _check_dispute(
        self,
        card: Card,
        sources_by_id: dict[str, Source],
        *,
        semaphore: asyncio.Semaphore | None = None,
        deduper: RequestDeduper | None = None,
    ) -> None:
        """Mark ``card`` disputed when its sources materially conflict.

        An LLM failure, malformed output, or accounts that are not verbatim
        quotes from two distinct cited sources are all treated as no conflict.
        """
        ids = [card.source_id, *card.additional_source_ids]
        cited = [sources_by_id[i] for i in ids if i in sources_by_id]
        if len(cited) < 2:
            return
        try:
            if self._dispute_client is None:
                self._dispute_client = AsyncGroq(api_key=os.environ["LLM_API_KEY"])
            listing = "\n\n".join(
                f"[{s.id}] {s.excerpt[:_EXCERPT_MAX]}" for s in cited
            )
            user_content = f"Entity: {card.title[:_TITLE_MAX]}\n\nExcerpts:\n{listing}"
            client = self._dispute_client

            async def call():
                async with semaphore or asyncio.Semaphore(LLM_CONCURRENCY):
                    return await chat_json(
                        client,
                        stage="DisputeCheck",
                        messages=[
                            {"role": "system", "content": _DISPUTE_PROMPT},
                            {"role": "user", "content": user_content},
                        ],
                        expected=dict,
                        max_tokens=1024,
                        temperature=0.1,
                        lenient_keys=["conflict", "accounts"],
                    )

            if deduper is not None:
                data = await deduper.run(fingerprint("DisputeCheck", user_content), call)
            else:
                data = await call()
        except Exception as exc:  # noqa: BLE001
            self._log_stage_failure("DisputeCheck", exc)
            return
        if not isinstance(data, dict) or data.get("conflict") is not True:
            return
        accounts: list[CompetingAccount] = []
        raw = data.get("accounts")
        for item in raw if isinstance(raw, list) else []:
            if not isinstance(item, dict):
                continue
            src = sources_by_id.get(item.get("source_id"))
            quote = item.get("quote")
            if (
                src is None
                or src.id not in ids
                or not isinstance(quote, str)
                or not quote.strip()
                or quote not in src.excerpt
            ):
                self._log_unsupported_citation("DisputeCheck")
                continue
            if all(a.source_id != src.id for a in accounts):
                accounts.append(CompetingAccount(source_id=src.id, quote=quote))
        if len(accounts) >= 2:
            card.claim_classification = "disputed"
            card.competing_accounts = accounts

    async def _extract_from_sources(
        self,
        sources: list[Source],
        *,
        semaphore: asyncio.Semaphore | None = None,
        deduper: RequestDeduper | None = None,
    ) -> dict[str, list[Entity]]:
        """Run entity extraction on each source excerpt (bounded concurrency).

        Sources with identical excerpts share one extraction call.

        A failure for one source is logged and that source is skipped. Entities
        whose name does not appear in the source's retained text are discarded.
        """
        semaphore = semaphore or asyncio.Semaphore(LLM_CONCURRENCY)
        deduper = deduper or RequestDeduper()

        async def extract(excerpt: str) -> list[Entity] | None:
            async with semaphore:
                try:
                    return await asyncio.to_thread(self._extractor.extract, excerpt)
                except Exception as exc:  # noqa: BLE001
                    self._log_stage_failure("EntityExtractor(source)", exc)
                    return None

        async def one(src: Source) -> tuple[str, list[Entity]]:
            excerpt = src.excerpt[:_EXCERPT_MAX]
            found = await deduper.run(
                fingerprint("EntityExtractor(source)", excerpt),
                lambda: extract(excerpt),
            )
            if found is None:
                return src.id, []
            haystack = normalise_title(src.excerpt)
            supported: list[Entity] = []
            for ent in found or []:
                key = normalise_title(ent.name)
                if key and key in haystack:
                    supported.append(ent)
                else:
                    self._log_unsupported_citation("EntityExtractor(source)")
            return src.id, supported

        results = await asyncio.gather(*(one(s) for s in sources))
        return dict(results)

    @staticmethod
    def _merge_entities(
        story_entities: list[Entity],
        story_text: str,
        story_source: Source,
        sources: list[Source],
        per_source: dict[str, list[Entity]],
    ) -> list[_Merged]:
        """Merge entities by normalised title, collecting every citing source id."""
        merged: dict[str, _Merged] = {}
        order: list[str] = []
        story_haystack = normalise_title(story_text)

        def add(
            entity: Entity, source_id: str | None, story_index: int | None = None
        ) -> None:
            key = normalise_title(entity.name)
            if not key:
                return
            if key not in merged:
                merged[key] = _Merged(
                    entity=entity,
                    source_ids=[],
                    story_index=story_index,
                    discovery_index=len(order),
                )
                order.append(key)
            if source_id and source_id not in merged[key].source_ids:
                merged[key].source_ids.append(source_id)

        for index, ent in enumerate(story_entities):
            add(
                ent,
                story_source.id if normalise_title(ent.name) in story_haystack else None,
                index,
            )
        for src in sources:
            for ent in per_source.get(src.id, []):
                add(ent, src.id)
        # A source that names a story entity (even if its own extraction missed
        # it) is a further source for that entity.
        for key in order:
            for src in sources:
                if key in normalise_title(src.excerpt):
                    sid = src.id
                    if sid not in merged[key].source_ids:
                        merged[key].source_ids.append(sid)
        result: list[_Merged] = []
        for key in order:
            m = merged[key]
            if not m.source_ids:
                # Story-derived entity the story text itself does not name
                # verbatim: it still came from the story source.
                m.source_ids.append(story_source.id)
            result.append(m)
        return result

    async def run(self, story_input: str) -> AsyncGenerator[str, None]:
        """Yield SSE-formatted event strings as the pipeline progresses.

        Each yielded string is a complete SSE frame ready to be sent to the
        client, e.g.::

            data: {"type": "pipeline.step", "data": {"step": "EntityExtractor"}}\\n\\n
        """
        llm_semaphore = asyncio.Semaphore(LLM_CONCURRENCY)
        request_deduper = RequestDeduper(max_entries=512)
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
                story_text = filter_story_text(story_input)
                if len(story_text.strip()) < MIN_STORY_CHARS:
                    yield _encode_sse("pipeline.error", {"message": MIN_STORY_MESSAGE})
                    return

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

            # ── Steps 3-4a: Search, retrieve and extract, only as needed ──
            # Work proceeds in small batches and stops as soon as enough
            # distinct entities exist to fill the card cap, so search, fetch
            # and LLM usage stay bounded (provider rate limits).
            yield _encode_sse("pipeline.step", {"step": "SearchAgent"})
            yield _encode_sse("pipeline.step", {"step": "SourceRetriever"})

            search_results: list = []
            sources: list[Source] = []
            usable_sources: list[Source] = []
            per_source: dict[str, list[Entity]] = {}
            seen_urls: set[str] = set()
            fetch_budget = MAX_FETCH_URLS
            needed = MAX_CARDS - 1  # non-story cards required

            def _merged_now() -> list[_Merged]:
                return self._merge_entities(
                    entities, story_text, story_source, usable_sources, per_source
                )

            batch_start = 0
            while batch_start < len(entities) and fetch_budget > 0:
                batch = entities[batch_start : batch_start + SEARCH_BATCH_SIZE]
                batch_start += SEARCH_BATCH_SIZE
                try:
                    found = await asyncio.to_thread(self._search_agent.search, batch)
                except Exception as exc:  # noqa: BLE001
                    self._log_stage_failure("SearchAgent", exc)
                    found = []
                fresh = []
                for r in found:
                    if r.url in seen_urls:
                        continue
                    seen_urls.add(r.url)
                    fresh.append(r)
                fresh = fresh[:fetch_budget]
                fetch_budget -= len(fresh)
                search_results.extend(fresh)
                if not fresh:
                    continue
                try:
                    got = await self._source_retriever.retrieve(fresh)
                except Exception as exc:  # noqa: BLE001
                    self._log_stage_failure("SourceRetriever", exc)
                    got = []
                sources.extend(got)
                new_usable = [s for s in got if s.excerpt and s.excerpt.strip()]
                usable_sources.extend(new_usable)
                per_source.update(
                    await self._extract_from_sources(
                        new_usable, semaphore=llm_semaphore, deduper=request_deduper
                    )
                )
                if len(_merged_now()) >= needed:
                    break

            all_sources: list[Source] = [story_source, *sources]

            if not usable_sources:
                yield _encode_sse(
                    "pipeline.message",
                    {
                        "message": "No further sources were retrieved.",
                        "failed_or_empty_count": max(
                            len(search_results) - len(usable_sources), 0
                        ),
                    },
                )

            # Merge by normalised title. Story entities come first so that the
            # story is the first cited source whenever it names the entity.
            merged = _merged_now()

            # Build every candidate first; selection decides what is emitted.
            sources_by_id = {s.id: s for s in all_sources}
            candidates: list[CardCandidate] = []
            for m in merged:
                entity = m.entity
                source_ids = m.source_ids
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
                    body=entity.context[:_CONTEXT_MAX],
                    source_id=source_ids[0],
                    additional_source_ids=list(source_ids[1:]),
                )
                candidates.append(
                    CardCandidate(
                        entity=entity,
                        card=card,
                        source_ids=tuple(source_ids),
                        story_index=m.story_index,
                        discovery_index=m.discovery_index,
                    )
                )

            selection = select_cards(story_card, candidates, sources_by_id)
            kept = selection.selected_candidates
            entities = [c.entity for c in kept]
            all_cards: list[Card] = list(selection.cards)
            entity_name_to_card: dict[str, Card] = {}
            cards_per_source: dict[str, int] = {}
            for cand in kept:
                entity_name_to_card[cand.entity.name] = cand.card
                for sid in {cand.card.source_id, *cand.card.additional_source_ids}:
                    cards_per_source[sid] = cards_per_source.get(sid, 0) + 1

            logger.info(
                "pipeline_selection_summary session_id=%s stage=CardSelection "
                "candidates=%d retained=%d omitted=%d title_duplicates=%d "
                "body_duplicates=%d type_counts=%s",
                self.session_id,
                len(candidates),
                len(kept),
                selection.omitted_count,
                selection.title_duplicate_count,
                selection.body_duplicate_count,
                json.dumps(selection.type_counts),
            )

            # Emit only retained Cards (Story Card first). The disputed-claim
            # check runs on retained multi-source Cards only, before emit.
            await asyncio.gather(
                *(
                    self._check_dispute(
                        cand.card,
                        sources_by_id,
                        semaphore=llm_semaphore,
                        deduper=request_deduper,
                    )
                    for cand in kept
                )
            )
            for cand in kept:
                yield _encode_sse("card.added", cand.card)

            logger.info(
                "pipeline_sourcing_summary session_id=%s stage=SourceRetriever "
                "discovered=%d retrieved=%d failed=%d cards_per_source=%s",
                self.session_id,
                len(search_results),
                len(usable_sources),
                max(len(search_results) - len(usable_sources), 0),
                json.dumps(cards_per_source),
            )

            # ── Step 4b: Image resolution (isolated; never blocks the board) ──
            # Source page metadata (title/og:image) is not retained by
            # SourceRetriever, so only the public reference path is used.
            yield _encode_sse("pipeline.step", {"step": "ImageResolver"})
            image_stats = ImageResolutionStats()
            image_request_id = str(uuid.uuid4())
            try:
                resolved_images = await self._image_resolver.resolve(
                    all_cards,
                    entities,
                    all_sources,
                    request_id=image_request_id,
                    session_id=self.session_id,
                    stats=image_stats,
                )
                logger.info(
                    "image_resolution_summary request_id=%s session_id=%s stage=ImageResolver "
                    "resolved=%d no_unique_match=%d failed=%d",
                    image_request_id,
                    self.session_id,
                    image_stats.resolved,
                    image_stats.no_unique_match,
                    image_stats.failed,
                )
            except Exception as exc:  # noqa: BLE001
                self._log_stage_failure("ImageResolver", exc)
                resolved_images = []

            cards_by_id = {c.id: c for c in all_cards}
            for resolved in resolved_images:
                card = cards_by_id.get(resolved.card_id)
                if card is None:
                    continue
                try:
                    get_image_store().put(
                        resolved.content,
                        resolved.content_type,
                        image_id=resolved.image.image_id,
                    )
                except Exception as exc:  # noqa: BLE001
                    self._log_stage_failure("ImageResolver", exc)
                    continue
                card.image = resolved.image
                yield _encode_sse(
                    "card.image",
                    {"card_id": card.id, "image": resolved.image.model_dump()},
                )

            # ── Step 5: Relationship building ─────────────────────────────
            yield _encode_sse("pipeline.step", {"step": "RelationshipBuilder"})
            try:
                raw_links = await self._relationship_builder.build_links(
                    entities, sources or [story_source],
                    session_id=self.session_id,
                    semaphore=llm_semaphore,
                    deduper=request_deduper,
                )
            except Exception as exc:  # noqa: BLE001
                self._log_stage_failure("RelationshipBuilder", exc)
                raw_links = []

            # Resolve entity-name placeholders to actual Card ids.
            all_links: list[StringLink] = []
            retained = {s.id: s for s in sources}
            retained[story_source.id] = story_source
            for link in raw_links:
                cited = retained.get(link.source_id)
                if cited is None or (
                    link.evidence_quote
                    and link.evidence_quote not in cited.excerpt
                ):
                    self._log_unsupported_citation("RelationshipBuilder")
                    continue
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
            try:
                trail = await self._trail_builder.build(all_cards, all_sources)
            except Exception as exc:  # noqa: BLE001
                self._log_stage_failure("TrailBuilder", exc)
                trail = [c.id for c in all_cards if c.type == "event"] or [
                    c.id for c in all_cards
                ]

            # Referential integrity: the Trail may only name retained Cards.
            retained_ids = {c.id for c in all_cards}
            source_ids_all = {s.id for s in all_sources}
            trail = list(dict.fromkeys(t for t in trail if t in retained_ids))
            if not trail:
                trail = [story_card.id]

            # ── Step 7: Turning point identification ──────────────────────
            yield _encode_sse("pipeline.step", {"step": "TurningPointIdentifier"})
            try:
                turning_point, runner_ups = await self._turning_point_id.identify(
                    trail, all_cards, all_sources
                )
            except Exception as exc:  # noqa: BLE001
                self._log_stage_failure("TurningPointIdentifier", exc)
                first_id = trail[0] if trail else story_card.id
                turning_point = TurningPoint(
                    card_id=first_id,
                    explanation="Analysis could not be completed.",
                    source_id=story_source.id,
                )
                runner_ups = []

            if (
                turning_point.card_id not in retained_ids
                or turning_point.source_id not in source_ids_all
            ):
                self._log_unsupported_citation("TurningPointIdentifier")
                turning_point = TurningPoint(
                    card_id=trail[0],
                    explanation="Analysis could not be completed.",
                    source_id=story_source.id,
                )
            runner_ups = [
                r
                for r in runner_ups
                if r.card_id in retained_ids
                and r.source_id in source_ids_all
            ]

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
