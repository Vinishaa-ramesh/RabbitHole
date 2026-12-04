"""Tests for ImageResolver (no real network: httpx.MockTransport + patched DNS).

Validates: Requirements 3.1-3.6, 3.8
"""

from __future__ import annotations

import asyncio
import logging
from urllib.parse import quote

import httpx
import pytest
from hypothesis import given, settings
from hypothesis import strategies as st

from app.models.schema import Card, Source
from app.pipeline.image_resolver import ImageResolver, SourcePage, normalise_title
from app.services import image_guard

PNG = b"\x89PNG\r\n\x1a\n" + b"0" * 32
THUMB = "https://upload.wikimedia.org/wikipedia/commons/thumb/a/ab/Ada_Lovelace.jpg/320px-Ada_Lovelace.jpg"
LOGO_THUMB = "https://upload.wikimedia.org/wikipedia/commons/thumb/c/cd/Acme.svg/320px-Acme.svg.png"


@pytest.fixture(autouse=True)
def public_dns(monkeypatch):
    async def fake_resolve(host: str, port: int) -> list[str]:
        return ["93.184.216.34"]

    monkeypatch.setattr(image_guard, "_resolve", fake_resolve)


def _summary(title: str, *, type_: str = "standard", thumb: str | None = THUMB, extract: str = "A person.") -> dict:
    body: dict = {
        "type": type_,
        "title": title,
        "extract": extract,
        "content_urls": {"desktop": {"page": "https://en.wikipedia.org/wiki/" + quote(title.replace(" ", "_"))}},
    }
    if thumb:
        body["thumbnail"] = {"source": thumb}
    return body


def _imageinfo(artist: str = "<a href='x'>Jane Doe</a>", licence: str = "CC BY-SA 4.0") -> dict:
    return {
        "query": {
            "pages": [
                {
                    "imageinfo": [
                        {
                            "extmetadata": {
                                "Artist": {"value": artist},
                                "LicenseShortName": {"value": licence},
                            }
                        }
                    ]
                }
            ]
        }
    }


def make_transport(summaries: dict[str, dict | int], *, info: dict | None = None, image_type="image/png",
                   image_body: bytes = PNG, seen: list[str] | None = None):
    def handler(request: httpx.Request) -> httpx.Response:
        host = request.headers.get("host", request.url.host)
        if seen is not None:
            seen.append(f"{host}{request.url.path}")
        if host == "en.wikipedia.org" and "/page/summary/" in request.url.path:
            key = request.url.path.rsplit("/", 1)[-1]
            value = summaries.get(key.replace("%20", "_"), 404)
            if isinstance(value, int):
                return httpx.Response(value)
            return httpx.Response(200, json=value)
        if request.url.path.endswith("/api.php"):
            return httpx.Response(200, json=info if info is not None else _imageinfo())
        if host in ("upload.wikimedia.org", "thumb.wikimedia.org"):
            return httpx.Response(200, content=image_body, headers={"content-type": image_type})
        return httpx.Response(404)

    return httpx.MockTransport(handler)


def _card(cid: str, title: str, type_: str = "person") -> Card:
    return Card(id=cid, type=type_, title=title, source_id="s1")


SOURCES = [Source(id="s1", url="https://news.example/a", excerpt="x")]


def resolve(cards, transport, entities=(), pages=None):
    return asyncio.run(
        ImageResolver(transport=transport).resolve(
            cards, entities, SOURCES, request_id="req-1", session_id="sess-1", pages=pages
        )
    )


def test_unambiguous_person_match_records_full_credit():
    out = resolve([_card("c1", "Ada Lovelace")], make_transport({"Ada_Lovelace": _summary("Ada Lovelace")}))
    assert len(out) == 1
    img = out[0].image
    assert out[0].card_id == "c1" and out[0].content == PNG and out[0].content_type == "image/png"
    assert img.kind == "photo" and img.entity_name == "Ada Lovelace"
    assert img.credit == "Jane Doe / Wikimedia Commons"
    assert img.licence == "CC BY-SA 4.0"
    assert img.source_page_url == "https://en.wikipedia.org/wiki/Ada_Lovelace"
    assert img.origin_url == THUMB
    assert img.retrieved_at.endswith("+00:00") and img.image_id and img.image_id != "pending"


def test_organization_gets_logo():
    t = make_transport({"Acme": _summary("Acme", thumb=LOGO_THUMB)})
    out = resolve([_card("c1", "Acme", "organization")], t)
    assert out[0].image.kind == "logo"


def test_place_resolved_via_entities_gets_photo():
    from types import SimpleNamespace

    t = make_transport({"Paris": _summary("Paris")})
    out = resolve([_card("c1", "Paris", "event")], t, entities=[SimpleNamespace(name="Paris", type="place")])
    assert out[0].image.kind == "photo"


def test_non_entity_cards_are_ignored():
    seen: list[str] = []
    out = resolve([_card("c1", "Ada Lovelace", "quote")], make_transport({}, seen=seen))
    assert out == [] and seen == []


@pytest.mark.parametrize(
    "summary",
    [
        _summary("Mercury", type_="disambiguation"),
        _summary("Mercury", extract="Mercury may refer to:"),
        _summary("Mercury", thumb=None),
        _summary("Mercury", thumb="https://upload.wikimedia.org/wikipedia/commons/a/ab/Mercury.svg"),
        _summary("Mercury", thumb="https://evil.example/Mercury.jpg"),
    ],
)
def test_ambiguous_or_unusable_page_assigns_no_image(summary, caplog):
    with caplog.at_level(logging.DEBUG):
        out = resolve([_card("c1", "Mercury")], make_transport({"Mercury": summary}))
    assert out == []
    assert any("error_category=no_unique_match" in r.message for r in caplog.records)
    # no_unique_match is expected, never logged at warning or above (Requirement 15.8)
    assert all(r.levelno < logging.WARNING for r in caplog.records if "no_unique_match" in r.message)


def test_redirect_to_different_canonical_title_is_accepted():
    # Updated for task 15 (was: "redirected to a different title" rejected). A
    # standard page reached through a redirect is now a confirmed match.
    out = resolve([_card("c1", "Mercury")], make_transport({"Mercury": _summary("Mercury (planet)")}))
    assert len(out) == 1


def test_person_without_reference_entry_gets_no_image_even_with_og_image():
    page = SourcePage("s1", "https://news.example/a", "Ada Lovelace", "https://news.example/ada.jpg")
    seen: list[str] = []
    out = resolve([_card("c1", "Ada Lovelace")], make_transport({}, seen=seen), pages=[page])
    assert out == []
    assert not any(s.startswith("news.example") for s in seen)


def test_og_image_used_for_organization_when_page_title_matches_exactly():
    page = SourcePage("s1", "https://acme.example/about", "Acme", "/logo.png")

    def handler(request: httpx.Request) -> httpx.Response:
        assert request.headers["host"] == "acme.example"
        return httpx.Response(200, content=PNG, headers={"content-type": "image/png"})

    out = resolve([_card("c1", "Acme", "organization")], httpx.MockTransport(handler), pages=[page])
    img = out[0].image
    assert img.kind == "logo" and img.source_page_url == "https://acme.example/about"
    assert img.origin_url == "https://acme.example/logo.png" and img.licence is None
    assert "acme.example" in img.credit


def test_og_image_with_conflicting_pages_is_not_used():
    pages = [
        SourcePage("s1", "https://a.example/", "Acme", "https://a.example/1.png"),
        SourcePage("s1", "https://b.example/", "Acme", "https://b.example/2.png"),
    ]
    out = resolve([_card("c1", "Acme", "organization")], make_transport({}), pages=pages)
    assert out == []


def test_og_image_page_title_must_match_exactly():
    page = SourcePage("s1", "https://acme.example/", "Acme Corp news", "https://acme.example/1.png")
    assert resolve([_card("c1", "Acme", "organization")], make_transport({}), pages=[page]) == []


def test_missing_creator_assigns_no_image():
    t = make_transport({"Ada_Lovelace": _summary("Ada Lovelace")}, info=_imageinfo(artist=""))
    assert resolve([_card("c1", "Ada Lovelace")], t) == []


@pytest.mark.parametrize(
    "kwargs,category",
    [
        ({"image_type": "text/html"}, "not_image"),
        ({"image_type": "image/svg+xml"}, "not_image"),
        ({"image_body": b"0" * (5 * 1024 * 1024 + 1)}, "too_large"),
    ],
)
def test_image_guard_failures_log_context_and_assign_none(kwargs, category, caplog):
    t = make_transport({"Ada_Lovelace": _summary("Ada Lovelace")}, **kwargs)
    with caplog.at_level(logging.WARNING):
        out = resolve([_card("c1", "Ada Lovelace")], t)
    assert out == []
    msgs = [r.message for r in caplog.records if "image_resolution_failed" in r.message]
    assert len(msgs) == 1
    assert "request_id=req-1" in msgs[0] and "session_id=sess-1" in msgs[0]
    assert 'stage=ImageResolver' in msgs[0] and f"error_category={category}" in msgs[0]
    assert "Ada" not in msgs[0] and "upload.wikimedia" not in msgs[0]


def test_private_address_is_rejected(monkeypatch, caplog):
    async def private(host, port):
        return ["10.0.0.5"]

    monkeypatch.setattr(image_guard, "_resolve", private)
    with caplog.at_level(logging.WARNING):
        out = resolve([_card("c1", "Ada Lovelace")], make_transport({"Ada_Lovelace": _summary("Ada Lovelace")}))
    assert out == []
    assert any("error_category=unsafe_url" in r.message for r in caplog.records)


def test_api_failure_assigns_no_image_and_does_not_raise(caplog):
    with caplog.at_level(logging.WARNING):
        out = resolve([_card("c1", "Ada Lovelace")], make_transport({"Ada_Lovelace": 500}))
    assert out == []
    assert any("error_category=fetch_failed" in r.message for r in caplog.records)


@settings(max_examples=100, deadline=None)
@given(
    name=st.text(alphabet="abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789 ", min_size=1, max_size=20),
    disamb=st.booleans(),
    same_title=st.booleans(),
)
def test_property_image_only_on_unique_confirmed_match(name, disamb, same_title):
    """Feature: detective-board-redesign, Property 25: Card_Image is assigned only on a unique confirmed match."""
    title = name if same_title else name + " (other)"
    summary = _summary(title, type_="disambiguation" if disamb else "standard")
    key = quote(name.strip().replace(" ", "_"), safe="")
    out = resolve([_card("c1", name)], make_transport({key: summary}))
    # Updated for task 15: a differing canonical title (redirect) no longer blocks a
    # match; only a disambiguation page does.
    if name.strip() and not disamb:
        assert len(out) == 1
    else:
        assert out == []


def test_normalise_title():
    assert normalise_title("  Ada_ Lovelace ") == normalise_title("ada lovelace")


_NAME_ALPHABET = "abcdefghijklmnopqrstuvwxyz"
_CREDITS = st.from_regex(r"[A-Za-z]{2,12}( [A-Za-z]{2,12})?", fullmatch=True)


@settings(max_examples=100, deadline=None)
@given(
    name=st.from_regex(r"[A-Z][a-z]{2,10}( [A-Z][a-z]{2,10})?", fullmatch=True),
    artist=_CREDITS,
    licence=st.sampled_from(["CC BY 4.0", "CC BY-SA 3.0", "Public domain"]),
    card_type=st.sampled_from(["person", "organization"]),
)
def test_property_assigned_image_has_credit_and_backend_origin(name, artist, licence, card_type):
    """Feature: detective-board-redesign, Property 27: Every assigned Card_Image carries an Image_Credit and a Backend-origin URL."""
    key = quote(name.replace(" ", "_"), safe="")
    t = make_transport({key: _summary(name)}, info=_imageinfo(artist=artist, licence=licence))
    out = resolve([_card("c1", name, card_type)], t)
    assert len(out) == 1
    img = out[0].image
    assert img.credit.strip() and artist in img.credit
    assert img.licence == licence
    assert img.origin_url.startswith("https://") and img.source_page_url.startswith("https://")
    assert img.retrieved_at
    # The client-facing identifier is a backend-served id, never a third-party URL.
    assert img.image_id and img.image_id != "pending" and "/" not in img.image_id and ":" not in img.image_id


# ---------------------------------------------------------------------------
# Task 15.3: redirects, type consistency, stats and log levels (Requirement 15)
# ---------------------------------------------------------------------------
from app.pipeline.image_resolver import ImageResolutionStats, _description_matches_entity_type


def _resolve_with_stats(cards, transport, stats):
    return asyncio.run(
        ImageResolver(transport=transport).resolve(
            cards, (), SOURCES, request_id="req-1", session_id="sess-1", stats=stats
        )
    )


def test_http_redirect_to_canonical_title_is_followed_and_accepted():
    """A 301 from the entered name to the canonical summary URL is a confirmed match."""
    canonical = "https://en.wikipedia.org/api/rest_v1/page/summary/Elon_Musk"

    def handler(request: httpx.Request) -> httpx.Response:
        host, path = request.headers.get("host", request.url.host), request.url.path
        if host == "en.wikipedia.org" and path.endswith("/summary/Musk"):
            return httpx.Response(301, headers={"location": canonical})
        if host == "en.wikipedia.org" and path.endswith("/summary/Elon_Musk"):
            return httpx.Response(200, json=_summary("Elon Musk", extract="Businessman."))
        if path.endswith("/api.php"):
            return httpx.Response(200, json=_imageinfo())
        if host == "upload.wikimedia.org":
            return httpx.Response(200, content=PNG, headers={"content-type": "image/png"})
        return httpx.Response(404)

    out = resolve([_card("c1", "Musk")], httpx.MockTransport(handler))
    assert len(out) == 1
    assert out[0].image.source_page_url == "https://en.wikipedia.org/wiki/Elon_Musk"
    assert out[0].image.entity_name == "Musk"


def test_redirect_to_other_host_is_rejected():
    def handler(request: httpx.Request) -> httpx.Response:
        return httpx.Response(302, headers={"location": "https://evil.example/x"})

    assert resolve([_card("c1", "Musk")], httpx.MockTransport(handler)) == []


@pytest.mark.parametrize("page_type", ["disambiguation", "no-extract", "mainpage", "", None])
def test_non_standard_page_types_are_rejected(page_type):
    summary = _summary("Mercury")
    summary["type"] = page_type
    assert resolve([_card("c1", "Mercury")], make_transport({"Mercury": summary})) == []


def test_empty_canonical_title_is_rejected():
    assert resolve([_card("c1", "Mercury")], make_transport({"Mercury": _summary("  ")})) == []


@pytest.mark.parametrize(
    "description,entity_type,expected",
    [
        ("American politician", "person", True),
        ("American multinational technology company", "organization", True),
        ("Capital city of France", "place", True),
        ("American technology company", "person", False),
        ("American politician", "organization", False),
        ("Capital city of France", "organization", False),
        ("Something unclassifiable", "person", True),
        ("", "organization", True),
        ("American politician", "unknown-type", True),
    ],
)
def test_description_matches_entity_type(description, entity_type, expected):
    assert _description_matches_entity_type(description, entity_type) is expected


def test_type_mismatched_description_assigns_no_image():
    summary = _summary("Apple Inc.")
    summary["description"] = "American multinational technology company"
    assert resolve([_card("c1", "Apple Inc.", "person")], make_transport({"Apple_Inc.": summary})) == []


def test_alias_with_consistent_description_is_accepted():
    summary = _summary("Taylor Swift")
    summary["description"] = "American singer-songwriter"
    out = resolve([_card("c1", "T. Swift")], make_transport({"T._Swift": summary}))
    assert len(out) == 1


def test_stats_count_resolved_no_unique_match_and_failed_separately():
    t = make_transport(
        {
            "Ada_Lovelace": _summary("Ada Lovelace"),
            "Mercury": _summary("Mercury", type_="disambiguation"),
            "Bob_Broken": 500,
        }
    )
    stats = ImageResolutionStats()
    out = _resolve_with_stats(
        [_card("c1", "Ada Lovelace"), _card("c2", "Mercury"), _card("c3", "Bob Broken")], t, stats
    )
    assert [o.card_id for o in out] == ["c1"]
    assert (stats.resolved, stats.no_unique_match, stats.failed) == (1, 1, 1)


def test_missing_page_404_counts_as_no_unique_match_not_failed():
    stats = ImageResolutionStats()
    _resolve_with_stats([_card("c1", "Nobody Known")], make_transport({}), stats)
    assert (stats.resolved, stats.no_unique_match, stats.failed) == (0, 1, 0)


def test_duplicate_entities_are_counted_once():
    stats = ImageResolutionStats()
    t = make_transport({"Ada_Lovelace": _summary("Ada Lovelace")})
    out = _resolve_with_stats([_card("c1", "Ada Lovelace"), _card("c2", "ada  lovelace")], t, stats)
    assert len(out) == 2
    assert stats.resolved == 1


def test_no_unique_match_logged_at_info_only_never_warning(caplog):
    with caplog.at_level(logging.DEBUG, logger="app.pipeline.image_resolver"):
        resolve([_card("c1", "Mercury")], make_transport({"Mercury": _summary("Mercury", type_="disambiguation")}))
    recs = [r for r in caplog.records if "no_unique_match" in r.getMessage()]
    assert len(recs) == 1 and recs[0].levelno == logging.INFO
    assert not any(r.levelno >= logging.WARNING for r in caplog.records)


def test_network_failure_logged_at_warning_with_category(caplog):
    def handler(request: httpx.Request) -> httpx.Response:
        raise httpx.ConnectTimeout("timeout")

    with caplog.at_level(logging.DEBUG, logger="app.pipeline.image_resolver"):
        out = resolve([_card("c1", "Ada Lovelace")], httpx.MockTransport(handler))
    assert out == []
    recs = [r for r in caplog.records if "error_category=fetch_failed" in r.getMessage()]
    assert len(recs) == 1 and recs[0].levelno == logging.WARNING


@settings(max_examples=60, deadline=None)
@given(
    name=st.from_regex(r"[A-Z][a-z]{2,10} [A-Z][a-z]{2,10}", fullmatch=True),
    canonical=st.from_regex(r"[A-Z][a-z]{2,10} [A-Z][a-z]{2,10}", fullmatch=True),
)
def test_property_alias_never_blocks_confirmed_match_but_type_mismatch_does(name, canonical):
    """Feature: detective-board-redesign, Property 42: aliasing never blocks a Confirmed_Match, type mismatch does."""
    key = quote(name.replace(" ", "_"), safe="")
    ok = _summary(canonical)
    ok["description"] = "American politician"
    assert len(resolve([_card("c1", name)], make_transport({key: ok}))) == 1
    bad = _summary(canonical)
    bad["description"] = "American technology company"
    assert resolve([_card("c1", name)], make_transport({key: bad})) == []


@settings(max_examples=60, deadline=None)
@given(kind=st.sampled_from(["missing", "disambiguation", "match", "error"]), n=st.integers(1, 4))
def test_property_no_unique_match_is_never_a_failure(kind, n):
    """Feature: detective-board-redesign, Property 43: no_unique_match is never logged as a failure."""
    records: list[logging.LogRecord] = []

    class _Collect(logging.Handler):
        def emit(self, record):
            records.append(record)

    target = logging.getLogger("app.pipeline.image_resolver")
    handler, old_level = _Collect(level=logging.DEBUG), target.level
    target.addHandler(handler)
    target.setLevel(logging.DEBUG)
    names = [f"Person Number{'x' * i}" for i in range(n)]
    summaries: dict = {}
    for nm in names:
        key = nm.replace(" ", "_")
        if kind == "disambiguation":
            summaries[key] = _summary(nm, type_="disambiguation")
        elif kind == "match":
            summaries[key] = _summary(nm)
        elif kind == "error":
            summaries[key] = 500
    stats = ImageResolutionStats()
    try:
        _resolve_with_stats([_card(f"c{i}", nm) for i, nm in enumerate(names)], make_transport(summaries), stats)
    finally:
        target.removeHandler(handler)
        target.setLevel(old_level)
    assert stats.resolved + stats.no_unique_match + stats.failed == n
    warned = [r for r in records if r.levelno >= logging.WARNING]
    assert all("no_unique_match" not in r.getMessage() for r in warned)
    assert len(warned) == stats.failed
    if kind in ("missing", "disambiguation"):
        assert stats.failed == 0 and stats.no_unique_match == n


# --- Live-API compatibility (found in the task 17 browser check) ---------------

THUMB_HOST_URL = (
    "https://thumb.wikimedia.org/wikipedia/commons/thumb/a/ab/Ada_Lovelace.jpg/330px-Ada_Lovelace.jpg"
    "?utm_source=en.wikipedia.org&utm_campaign=api&utm_content=thumbnail"
)


def test_thumbnail_on_thumb_wikimedia_host_with_query_is_accepted():
    """The summary API now serves thumbnails from thumb.wikimedia.org with utm params."""
    seen: list[str] = []
    t = make_transport({"Ada_Lovelace": _summary("Ada Lovelace", thumb=THUMB_HOST_URL)}, seen=seen)
    out = resolve([_card("c1", "Ada Lovelace")], t)
    assert len(out) == 1
    assert out[0].image.origin_url == THUMB_HOST_URL
    assert out[0].image.credit == "Jane Doe / Wikimedia Commons"
    assert any(s.startswith("commons.wikimedia.org") for s in seen)


def test_thumbnail_on_unrelated_host_is_still_rejected():
    evil = "https://thumb.example.org/wikipedia/commons/thumb/a/ab/Ada.jpg/330px-Ada.jpg"
    t = make_transport({"Ada_Lovelace": _summary("Ada Lovelace", thumb=evil)})
    assert resolve([_card("c1", "Ada Lovelace")], t) == []


def test_wikimedia_requests_send_policy_compliant_user_agent():
    """Wikimedia rate-limits clients whose User-Agent carries no contact URL or email."""
    agents: set[str] = set()
    inner = make_transport({"Ada_Lovelace": _summary("Ada Lovelace", thumb=THUMB_HOST_URL)})

    def handler(request: httpx.Request) -> httpx.Response:
        agents.add(request.headers.get("user-agent", ""))
        return inner.handle_request(request)

    out = resolve([_card("c1", "Ada Lovelace")], httpx.MockTransport(handler))
    assert len(out) == 1
    assert agents and all("https://" in a for a in agents)
