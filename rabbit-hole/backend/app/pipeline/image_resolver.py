"""ImageResolver: resolve at most one CardImage per person, place or organization card.

Sources, in order:
1. ``og:image`` of an already retrieved source page whose title equals the entity name
   exactly (organizations and places only; person photos need a reference entry).
2. The public reference source (user-approved): Wikipedia REST summary, then
   Wikimedia ``imageinfo`` for credit and licence.

An image is assigned only when the entity resolves, directly or through a redirect,
to one ``standard`` reference page that is not a disambiguation page and whose short
description is not inconsistent with the entity type. The canonical page title may
differ from the entity name (alias, shortened form). Any failure assigns no
image and is logged with request_id, session_id, stage and error_category. Image
URLs are never logged with credentials or query strings.
"""

from __future__ import annotations

import asyncio
import html
import json
import logging
import re
import secrets
import unicodedata
from collections.abc import Iterable, Mapping, Sequence
from dataclasses import dataclass
from datetime import datetime, timezone
from typing import Any
from urllib.parse import quote, unquote, urljoin, urlsplit

import httpx

from app.models.schema import Card, CardImage, Source
from app.services.image_guard import WIKIMEDIA_USER_AGENT, ImageGuardError, redact_url, safe_fetch_image

logger = logging.getLogger(__name__)

STAGE = "ImageResolver"

WIKIPEDIA_SUMMARY_URL = "https://en.wikipedia.org/api/rest_v1/page/summary/"
COMMONS_API_URL = "https://commons.wikimedia.org/w/api.php"
EN_WIKIPEDIA_API_URL = "https://en.wikipedia.org/w/api.php"
# The summary API serves thumbnails from either host (thumb.wikimedia.org since 2026).
_WIKIMEDIA_IMAGE_HOSTS = frozenset({"upload.wikimedia.org", "thumb.wikimedia.org"})
_USER_AGENT = WIKIMEDIA_USER_AGENT
_API_TIMEOUT = 5.0
_MAX_API_BYTES = 1024 * 1024
_MAX_NAME_LENGTH = 200
# Wikimedia asks API clients to keep at most 3 concurrent requests.
_CONCURRENCY = 3
_RASTER_EXTENSIONS = (".jpg", ".jpeg", ".png", ".webp")

_KIND_BY_TYPE = {"person": "photo", "place": "photo", "organization": "logo"}

_MAX_REDIRECTS = 3
_REDIRECT_STATUSES = (301, 302, 303, 307, 308)
_SUMMARY_HOST = "en.wikipedia.org"
_SUMMARY_PATH_PREFIX = "/api/rest_v1/page/summary/"
# Keyword patterns over Wikipedia's terse short descriptions. The category whose
# keyword appears first in the description wins; no match means "unclassifiable".
_TYPE_PATTERNS: dict[str, re.Pattern[str]] = {
    "person": re.compile(
        r"\b(?:politician|businessm[ae]n|businesswom[ae]n|entrepreneur|actor|actress|singer|"
        r"musician|rapper|writer|author|poet|novelist|journalist|lawyer|judge|attorney|"
        r"scientist|physicist|chemist|mathematician|economist|philosopher|historian|"
        r"professor|engineer|inventor|artist|painter|sculptor|director|producer|"
        r"athlete|footballer|player|coach|boxer|soldier|general|officer|president|"
        r"prime minister|senator|governor|mayor|diplomat|activist|investor|banker|"
        r"executive|ceo|founder|philanthropist|astronaut|explorer|monarch|king|queen|"
        r"prince|princess|bishop|pope|priest|footballer|comedian|chef|model|"
        r"(?:born|died)\s+\d{4}|\(\s*(?:born\s+)?\d{4}\s*[\u2013-])",
        re.IGNORECASE,
    ),
    "organization": re.compile(
        r"\b(?:company|companies|corporation|organi[sz]ation|agency|university|college|"
        r"school|institute|institution|foundation|bank|firm|conglomerate|business|"
        r"enterprise|party|union|association|committee|council|commission|ministry|"
        r"department|authority|alliance|league|club|team|band|group|network|publisher|"
        r"newspaper|broadcaster|retailer|manufacturer|startup|nonprofit|non-profit|"
        r"charity|court|regulator|military|army|navy)\b",
        re.IGNORECASE,
    ),
    "place": re.compile(
        r"\b(?:city|town|village|country|state|province|region|county|district|"
        r"capital|island|islands|river|lake|mountain|mountains|valley|sea|ocean|bay|"
        r"peninsula|continent|neighbou?rhood|municipality|borough|territory|"
        r"building|skyscraper|bridge|airport|stadium|park|street|road|landmark|"
        r"castle|palace|museum)\b",
        re.IGNORECASE,
    ),
}
_TAG_RE = re.compile(r"<[^>]+>")
_WS_RE = re.compile(r"\s+")


class _NoImage(Exception):
    """Internal: resolution ended without an image; carries the error category."""

    def __init__(self, error_category: str) -> None:
        self.error_category = error_category
        super().__init__(error_category)


@dataclass
class ImageResolutionStats:
    """Per-run counts by outcome category (one count per distinct entity resolved).

    ``no_unique_match`` (no confident reference page) is counted apart from
    ``failed`` (network, timeout, rejected URL, oversized response, ...).
    """

    resolved: int = 0
    no_unique_match: int = 0
    failed: int = 0


@dataclass(frozen=True)
class SourcePage:
    """Metadata of an already retrieved source page, supplied by the caller."""

    source_id: str
    url: str
    title: str | None
    og_image_url: str | None


@dataclass(frozen=True)
class ResolvedImage:
    """A resolved CardImage plus its validated bytes (for the image store)."""

    card_id: str
    image: CardImage
    content: bytes
    content_type: str


def normalise_title(value: str) -> str:
    """Normalise a name or page title for exact comparison."""
    text = unicodedata.normalize("NFKC", value).replace("_", " ")
    return _WS_RE.sub(" ", text).strip().casefold()


def _description_matches_entity_type(description: str, entity_type: str) -> bool:
    """Return False only when the description is actively inconsistent with the type.

    The category whose keyword appears first in the description is taken as the
    subject kind. A description that matches no category is unclassifiable and is
    treated as consistent, as is an unknown ``entity_type``.
    """
    if entity_type not in _TYPE_PATTERNS or not isinstance(description, str):
        return True
    best_kind: str | None = None
    best_pos: int | None = None
    for kind, pattern in _TYPE_PATTERNS.items():
        found = pattern.search(description)
        if found is not None and (best_pos is None or found.start() < best_pos):
            best_kind, best_pos = kind, found.start()
    return best_kind is None or best_kind == entity_type
def _clean_html(value: Any) -> str:
    if not isinstance(value, str):
        return ""
    return _WS_RE.sub(" ", html.unescape(_TAG_RE.sub("", value))).strip()


def _is_raster_url(url: str) -> bool:
    return urlsplit(url).path.lower().endswith(_RASTER_EXTENSIONS)


def _is_wikimedia_image_url(url: str) -> bool:
    try:
        parts = urlsplit(url)
    except ValueError:
        return False
    return parts.scheme == "https" and parts.hostname in _WIKIMEDIA_IMAGE_HOSTS


def _commons_file_name(image_url: str) -> tuple[str, str] | None:
    """Return (api_url, file name) for a upload.wikimedia.org image URL."""
    segments = [unquote(s) for s in urlsplit(image_url).path.split("/") if s]
    if len(segments) < 4 or segments[0] != "wikipedia":
        return None
    project = segments[1]
    if "thumb" in segments:
        idx = segments.index("thumb")
        if len(segments) <= idx + 3:
            return None
        name = segments[idx + 3]
    else:
        name = segments[-1]
    if not name:
        return None
    api = COMMONS_API_URL if project == "commons" else EN_WIKIPEDIA_API_URL
    return api, name


class ImageResolver:
    """Resolve Card_Images for person, place and organization cards."""

    def __init__(self, *, transport: httpx.AsyncBaseTransport | None = None) -> None:
        # ``transport`` is applied to API requests and image downloads (tests inject a mock).
        self._transport = transport

    async def resolve(
        self,
        cards: Sequence[Card],
        entities: Iterable[Any],
        sources: Sequence[Source],
        *,
        request_id: str,
        session_id: str,
        pages: Mapping[str, SourcePage] | Iterable[SourcePage] | None = None,
        stats: ImageResolutionStats | None = None,
    ) -> list[ResolvedImage]:
        """Return one ResolvedImage per card that could be resolved; others get none.

        ``entities`` supplies the entity type (any object with ``name`` and ``type``)
        for cards whose own type is not person/organization (e.g. places).
        ``sources`` is used only to attach valid source ids to supplied ``pages``.
        When ``stats`` is given it is filled with per-run outcome counts; the caller
        logs the aggregated summary line.
        """
        source_ids = {s.id for s in sources}
        page_list = list(pages.values()) if isinstance(pages, Mapping) else list(pages or [])
        page_list = [p for p in page_list if p.source_id in source_ids]

        place_names = {
            normalise_title(e.name)
            for e in entities
            if getattr(e, "type", None) == "place" and isinstance(getattr(e, "name", None), str)
        }

        targets: list[tuple[Card, str]] = []
        for card in cards:
            kind_type = card.type if card.type in ("person", "organization") else None
            if kind_type is None and normalise_title(card.title) in place_names:
                kind_type = "place"
            if kind_type is not None:
                targets.append((card, kind_type))

        semaphore = asyncio.Semaphore(_CONCURRENCY)
        cache: dict[tuple[str, str], _Resolution | None] = {}

        async with httpx.AsyncClient(
            timeout=httpx.Timeout(_API_TIMEOUT),
            headers={"User-Agent": _USER_AGENT, "Accept": "application/json"},
            follow_redirects=False,
            transport=self._transport,
        ) as client:

            async def one(card: Card, entity_type: str) -> ResolvedImage | None:
                key = (normalise_title(card.title), entity_type)
                async with semaphore:
                    if key not in cache:
                        cache[key] = await self._resolve_entity(
                            client, card.title, entity_type, page_list, request_id, session_id, stats
                        )
                resolution = cache[key]
                if resolution is None:
                    return None
                return ResolvedImage(
                    card_id=card.id,
                    image=resolution.image.model_copy(update={"image_id": secrets.token_urlsafe(16)}),
                    content=resolution.content,
                    content_type=resolution.content_type,
                )

            results = await asyncio.gather(*(one(c, t) for c, t in targets))
        return [r for r in results if r is not None]

    async def _resolve_entity(
        self,
        client: httpx.AsyncClient,
        name: str,
        entity_type: str,
        pages: list[SourcePage],
        request_id: str,
        session_id: str,
        stats: ImageResolutionStats | None = None,
    ) -> _Resolution | None:
        try:
            resolution = await self._resolve_entity_inner(client, name, entity_type, pages)
            if stats is not None:
                stats.resolved += 1
            return resolution
        except _NoImage as exc:
            category = exc.error_category
        except ImageGuardError as exc:
            category = exc.error_category
        except (httpx.HTTPError, OSError, ValueError, json.JSONDecodeError):
            category = "fetch_failed"
        except Exception:  # noqa: BLE001 - a card must never break the pipeline
            category = "fetch_failed"
        if category == "no_unique_match":
            # Expected outcome (no confident reference page), not a failure.
            if stats is not None:
                stats.no_unique_match += 1
            logger.info(
                "image_no_unique_match request_id=%s session_id=%s stage=%s error_category=%s entity_type=%s",
                request_id,
                session_id,
                STAGE,
                category,
                entity_type,
            )
            return None
        if stats is not None:
            stats.failed += 1
        logger.warning(
            "image_resolution_failed request_id=%s session_id=%s stage=%s error_category=%s entity_type=%s",
            request_id,
            session_id,
            STAGE,
            category,
            entity_type,
        )
        return None

    async def _resolve_entity_inner(
        self,
        client: httpx.AsyncClient,
        name: str,
        entity_type: str,
        pages: list[SourcePage],
    ) -> _Resolution:
        if not isinstance(name, str) or not name.strip() or len(name) > _MAX_NAME_LENGTH:
            raise _NoImage("no_unique_match")
        kind = _KIND_BY_TYPE[entity_type]

        # (1) Already retrieved source page. Not used for people: a person photo
        # requires an entry in the public reference source (Requirement 3.5).
        if entity_type != "person":
            og = self._match_source_page(name, pages)
            if og is not None:
                fetched = await safe_fetch_image(og[1], transport=self._transport)
                return _Resolution(
                    image=CardImage(
                        image_id="pending",
                        kind=kind,
                        entity_name=name,
                        credit=f"Image published on {urlsplit(og[0].url).hostname or 'source page'} "
                        "(og:image); rights holder not stated",
                        licence=None,
                        source_page_url=og[0].url,
                        origin_url=fetched.final_url,
                        retrieved_at=_now(),
                    ),
                    content=fetched.content,
                    content_type=fetched.content_type,
                )

        # (2) Public reference source.
        summary = await self._fetch_summary(client, name, entity_type)
        page_url = summary["page_url"]
        image_url = summary["image_url"]
        credit, licence = await self._fetch_credit(client, image_url)
        fetched = await safe_fetch_image(image_url, transport=self._transport)
        return _Resolution(
            image=CardImage(
                image_id="pending",
                kind=kind,
                entity_name=name,
                credit=credit,
                licence=licence,
                source_page_url=page_url,
                origin_url=image_url,
                retrieved_at=_now(),
            ),
            content=fetched.content,
            content_type=fetched.content_type,
        )

    @staticmethod
    def _match_source_page(name: str, pages: list[SourcePage]) -> tuple[SourcePage, str] | None:
        """Return (page, og:image URL) iff exactly one page title equals the name.

        Ambiguity (several matching pages with different images) yields no match.
        """
        wanted = normalise_title(name)
        matches: dict[str, SourcePage] = {}
        for page in pages:
            if not page.title or not page.og_image_url or normalise_title(page.title) != wanted:
                continue
            try:
                absolute = urljoin(page.url, page.og_image_url.strip())
            except ValueError:
                continue
            if urlsplit(absolute).scheme != "https" or not _is_raster_url(absolute):
                continue
            matches.setdefault(absolute, page)
        if len(matches) != 1:
            return None
        url, page = next(iter(matches.items()))
        return page, url

    async def _get_json(self, client: httpx.AsyncClient, url: str, **kwargs: Any) -> Any:
        response = await client.get(url, **kwargs)
        if response.status_code == 404:
            raise _NoImage("no_unique_match")
        if response.status_code != 200:
            raise _NoImage("fetch_failed")
        if len(response.content) > _MAX_API_BYTES:
            raise _NoImage("too_large")
        return response.json()

    async def _get_summary_json(self, client: httpx.AsyncClient, url: str) -> Any:
        """GET a summary URL, following redirects manually and only within the summary API."""
        current = url
        for _ in range(_MAX_REDIRECTS + 1):
            response = await client.get(current)
            if response.status_code not in _REDIRECT_STATUSES:
                if response.status_code == 404:
                    raise _NoImage("no_unique_match")
                if response.status_code != 200:
                    raise _NoImage("fetch_failed")
                if len(response.content) > _MAX_API_BYTES:
                    raise _NoImage("too_large")
                return response.json()
            location = response.headers.get("location")
            if not location:
                raise _NoImage("fetch_failed")
            target = urljoin(current, location)
            parts = urlsplit(target)
            if (
                parts.scheme != "https"
                or parts.hostname != _SUMMARY_HOST
                or not parts.path.startswith(_SUMMARY_PATH_PREFIX)
            ):
                raise _NoImage("fetch_failed")
            current = target
        raise _NoImage("fetch_failed")
    async def _fetch_summary(self, client: httpx.AsyncClient, name: str, entity_type: str) -> dict[str, str]:
        title = quote(name.strip().replace(" ", "_"), safe="")
        data = await self._get_summary_json(client, WIKIPEDIA_SUMMARY_URL + title)
        if not isinstance(data, dict):
            raise _NoImage("fetch_failed")
        # Disambiguation pages and every other non-standard type are rejected.
        if data.get("type") != "standard":
            raise _NoImage("no_unique_match")
        page_title = data.get("title")
        if not isinstance(page_title, str) or not page_title.strip():
            raise _NoImage("no_unique_match")
        # The canonical title may differ from the entity name (redirect target); a
        # standard page reached directly or via redirect is the match signal.
        extract = data.get("extract")
        if isinstance(extract, str) and re.search(r"\bmay refer to\b", extract[:300], re.IGNORECASE):
            raise _NoImage("no_unique_match")
        description = _clean_html(data.get("description"))
        if not _description_matches_entity_type(description, entity_type):
            raise _NoImage("no_unique_match")
        thumb = data.get("thumbnail")
        image_url = thumb.get("source") if isinstance(thumb, dict) else None
        if (
            not isinstance(image_url, str)
            or not _is_wikimedia_image_url(image_url)
            or not _is_raster_url(image_url)
        ):
            raise _NoImage("no_unique_match")

        content_urls = data.get("content_urls")
        desktop = content_urls.get("desktop") if isinstance(content_urls, dict) else None
        page_url = desktop.get("page") if isinstance(desktop, dict) else None
        if not isinstance(page_url, str) or urlsplit(page_url).scheme != "https":
            page_url = "https://en.wikipedia.org/wiki/" + quote(page_title.replace(" ", "_"), safe="")
        return {"page_url": page_url, "image_url": image_url}

    async def _fetch_credit(self, client: httpx.AsyncClient, image_url: str) -> tuple[str, str | None]:
        located = _commons_file_name(image_url)
        if located is None:
            raise _NoImage("no_unique_match")
        api_url, file_name = located
        data = await self._get_json(
            client,
            api_url,
            params={
                "action": "query",
                "titles": f"File:{file_name}",
                "prop": "imageinfo",
                "iiprop": "extmetadata",
                "format": "json",
                "formatversion": "2",
            },
        )
        try:
            info = data["query"]["pages"][0]["imageinfo"][0]["extmetadata"]
        except (KeyError, IndexError, TypeError):
            raise _NoImage("fetch_failed") from None
        if not isinstance(info, dict):
            raise _NoImage("fetch_failed")

        def field(key: str) -> str:
            entry = info.get(key)
            return _clean_html(entry.get("value")) if isinstance(entry, dict) else ""

        artist = field("Artist")
        credit_line = field("Credit")
        licence = field("LicenseShortName") or field("UsageTerms") or None
        author = artist or credit_line
        if not author:
            # Without a recorded creator the Image_Credit would be incomplete.
            raise _NoImage("fetch_failed")
        host = "Wikimedia Commons" if api_url == COMMONS_API_URL else "Wikipedia"
        return f"{author} / {host}", licence


@dataclass(frozen=True)
class _Resolution:
    image: CardImage
    content: bytes
    content_type: str


def _now() -> str:
    return datetime.now(timezone.utc).isoformat()


__all__ = ["ImageResolutionStats", "ImageResolver", "ResolvedImage", "SourcePage", "normalise_title", "redact_url"]
