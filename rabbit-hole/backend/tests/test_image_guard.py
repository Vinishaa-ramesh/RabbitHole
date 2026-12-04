"""Tests for image_guard (no real network: httpx.MockTransport + patched DNS).

Validates: Requirements 3.7, 3.8
"""

from __future__ import annotations

import asyncio
import ipaddress
import logging

import httpx
import pytest
from hypothesis import given, settings
from hypothesis import strategies as st

from app.services import image_guard
from app.services.image_guard import (
    MAX_IMAGE_BYTES,
    ImageGuardError,
    redact_url,
    safe_fetch_image,
    validate_image_url,
)

PNG = b"\x89PNG\r\n\x1a\n" + b"0" * 16
PUBLIC_IP = "93.184.216.34"


@pytest.fixture
def dns(monkeypatch):
    """Map host -> list of addresses; unknown hosts resolve to a public address."""
    table: dict[str, list[str]] = {}

    async def fake_resolve(host: str, port: int) -> list[str]:
        return table.get(host, [PUBLIC_IP])

    monkeypatch.setattr(image_guard, "_resolve", fake_resolve)
    return table


def run(coro):
    return asyncio.run(coro)


def category(url: str, transport=None) -> str:
    with pytest.raises(ImageGuardError) as info:
        run(safe_fetch_image(url, transport=transport))
    return info.value.error_category


def no_request_transport(calls: list):
    def handler(request: httpx.Request) -> httpx.Response:
        calls.append(request)
        return httpx.Response(200, content=PNG, headers={"content-type": "image/png"})

    return httpx.MockTransport(handler)


def test_valid_image_is_fetched(dns):
    t = httpx.MockTransport(lambda r: httpx.Response(200, content=PNG, headers={"content-type": "image/png; charset=x"}))
    out = run(safe_fetch_image("https://img.example/a.png", transport=t))
    assert out.content == PNG and out.content_type == "image/png"


def test_request_is_pinned_to_validated_ip_with_host_header(dns):
    seen = []

    def handler(request):
        seen.append((request.url.host, request.headers["host"]))
        return httpx.Response(200, content=PNG, headers={"content-type": "image/webp"})

    run(safe_fetch_image("https://img.example/a.webp", transport=httpx.MockTransport(handler)))
    assert seen == [(PUBLIC_IP, "img.example")]


@pytest.mark.parametrize("url", ["http://img.example/a.png", "ftp://img.example/a.png", "file:///etc/passwd", "//img.example/a.png"])
def test_non_https_is_rejected_without_request(dns, url):
    calls: list = []
    assert category(url, no_request_transport(calls)) == "unsafe_url"
    assert calls == []


@pytest.mark.parametrize(
    "address",
    ["10.0.0.1", "127.0.0.1", "169.254.169.254", "192.168.1.5", "172.16.0.9", "0.0.0.0", "224.0.0.1", "240.0.0.1", "::1", "fe80::1", "fc00::1", "::ffff:127.0.0.1"],
)
def test_non_public_address_is_rejected_without_request(dns, address):
    dns["internal.example"] = [address]
    calls: list = []
    assert category("https://internal.example/a.png", no_request_transport(calls)) == "unsafe_url"
    assert calls == []


def test_any_private_address_among_several_rejects(dns):
    dns["mixed.example"] = [PUBLIC_IP, "10.1.2.3"]
    assert category("https://mixed.example/a.png") == "unsafe_url"


@pytest.mark.parametrize(
    "url",
    ["https://user:pw@img.example/a.png", "https://img.example:8443/a.png", "https:///a.png", "", "https://[::1/a.png"],
)
def test_credentials_port_and_malformed_urls_rejected(dns, url):
    assert category(url) == "unsafe_url"


def test_literal_private_ip_in_url_rejected(dns, monkeypatch):
    async def literal(host, port):
        return [host]

    monkeypatch.setattr(image_guard, "_resolve", literal)
    assert category("https://127.0.0.1/a.png") == "unsafe_url"


def test_unresolvable_host_is_fetch_failed(monkeypatch):
    async def boom(host, port):
        raise OSError("nxdomain")

    monkeypatch.setattr(image_guard, "_resolve", boom)
    with pytest.raises(ImageGuardError) as info:
        run(validate_image_url("https://nope.example/a.png"))
    assert info.value.error_category == "fetch_failed"


def test_redirect_to_private_address_is_rejected(dns):
    dns["evil.example"] = ["192.168.0.10"]
    seen = []

    def handler(request):
        seen.append(request.headers["host"])
        return httpx.Response(302, headers={"location": "https://evil.example/x.png"})

    assert category("https://img.example/a.png", httpx.MockTransport(handler)) == "unsafe_url"
    assert seen == ["img.example"]


@pytest.mark.parametrize("location", ["http://img.example/b.png", "https://u:p@img.example/b.png", "https://img.example:444/b.png"])
def test_redirect_to_unsafe_url_is_rejected(dns, location):
    t = httpx.MockTransport(lambda r: httpx.Response(301, headers={"location": location}))
    assert category("https://img.example/a.png", t) == "unsafe_url"


def test_redirects_followed_up_to_three_then_stop(dns):
    hops = []

    def handler(request):
        hops.append(request.url.path)
        n = len(hops)
        if n <= 3:
            return httpx.Response(302, headers={"location": f"/r{n}"})
        return httpx.Response(200, content=PNG, headers={"content-type": "image/png"})

    assert run(safe_fetch_image("https://img.example/a.png", transport=httpx.MockTransport(handler))).content == PNG

    hops.clear()
    t = httpx.MockTransport(lambda r: httpx.Response(302, headers={"location": "/again"}))
    assert category("https://img.example/a.png", t) == "fetch_failed"


def test_redirect_without_location_fails(dns):
    assert category("https://img.example/a.png", httpx.MockTransport(lambda r: httpx.Response(302))) == "fetch_failed"


@pytest.mark.parametrize("ctype", ["text/html", "image/svg+xml", "image/gif", "application/octet-stream", ""])
def test_non_image_content_type_rejected(dns, ctype):
    t = httpx.MockTransport(lambda r: httpx.Response(200, content=b"<html>", headers={"content-type": ctype}))
    assert category("https://img.example/a.png", t) == "not_image"


def test_oversize_by_content_length_rejected(dns):
    t = httpx.MockTransport(
        lambda r: httpx.Response(200, content=b"x", headers={"content-type": "image/png", "content-length": str(MAX_IMAGE_BYTES + 1)})
    )
    assert category("https://img.example/a.png", t) == "too_large"


def test_oversize_by_streamed_body_rejected(dns):
    t = httpx.MockTransport(lambda r: httpx.Response(200, content=b"0" * (MAX_IMAGE_BYTES + 1), headers={"content-type": "image/png"}))
    assert category("https://img.example/a.png", t) == "too_large"


def test_exactly_max_size_is_accepted(dns):
    t = httpx.MockTransport(lambda r: httpx.Response(200, content=b"0" * MAX_IMAGE_BYTES, headers={"content-type": "image/jpeg"}))
    assert len(run(safe_fetch_image("https://img.example/a.jpg", transport=t)).content) == MAX_IMAGE_BYTES


@pytest.mark.parametrize("status", [404, 500])
def test_http_error_status_is_fetch_failed(dns, status):
    assert category("https://img.example/a.png", httpx.MockTransport(lambda r: httpx.Response(status))) == "fetch_failed"


def test_transport_error_is_fetch_failed(dns):
    def handler(request):
        raise httpx.ConnectTimeout("slow")

    assert category("https://img.example/a.png", httpx.MockTransport(handler)) == "fetch_failed"


def test_logs_never_contain_credentials_or_query(dns, caplog):
    url = "https://user:secret@img.example/a.png?token=abc123"
    with caplog.at_level(logging.WARNING):
        category(url)
    text = " ".join(r.getMessage() for r in caplog.records)
    assert "error_category=unsafe_url" in text
    assert "secret" not in text and "abc123" not in text and "user" not in text


def test_redact_url():
    assert redact_url("https://u:p@h.example/a/b.png?q=1#f") == "https://h.example/a/b.png"


def test_unknown_error_category_rejected():
    with pytest.raises(ValueError):
        ImageGuardError("bogus")


# ── Property 26 ──────────────────────────────────────────────────────────────

_hosts = st.from_regex(r"[a-z]{3,10}\.example", fullmatch=True)
_bad_ips = st.one_of(
    st.integers(0, 2**32 - 1).map(lambda n: str(ipaddress.IPv4Address(n))),
    st.integers(0, 2**128 - 1).map(lambda n: str(ipaddress.IPv6Address(n))),
).filter(lambda s: not ipaddress.ip_address(s).is_global)


@settings(max_examples=100, deadline=None)
@given(
    host=_hosts,
    scheme=st.sampled_from(["http", "ftp", "file", "data", "gopher", "ws"]),
    path=st.from_regex(r"/[a-z0-9]{1,10}\.png", fullmatch=True),
)
def test_property_non_https_schemes_rejected(host, scheme, path):
    """Feature: detective-board-redesign, Property 26: Unsafe image URLs are rejected."""
    calls: list = []
    with pytest.raises(ImageGuardError) as info:
        run(safe_fetch_image(f"{scheme}://{host}{path}", transport=no_request_transport(calls)))
    assert info.value.error_category == "unsafe_url" and calls == []


@settings(max_examples=100, deadline=None)
@given(host=_hosts, ip=_bad_ips)
def test_property_non_public_addresses_rejected(host, ip):
    """Feature: detective-board-redesign, Property 26: Unsafe image URLs are rejected."""
    calls: list = []

    async def go():
        original = image_guard._resolve

        async def fake(h, p):
            return [ip]

        image_guard._resolve = fake
        try:
            await safe_fetch_image(f"https://{host}/a.png", transport=no_request_transport(calls))
        finally:
            image_guard._resolve = original

    with pytest.raises(ImageGuardError) as info:
        run(go())
    assert info.value.error_category == "unsafe_url" and calls == []


@settings(max_examples=100, deadline=None)
@given(
    host=_hosts,
    user=st.from_regex(r"[a-z]{1,8}", fullmatch=True),
    port=st.integers(1, 65535).filter(lambda p: p != 443),
    use_port=st.booleans(),
)
def test_property_credentials_or_non_443_port_rejected(host, user, port, use_port):
    """Feature: detective-board-redesign, Property 26: Unsafe image URLs are rejected."""
    netloc = f"{host}:{port}" if use_port else f"{user}:pw@{host}"
    calls: list = []

    async def go():
        original = image_guard._resolve

        async def fake(h, p):
            return [PUBLIC_IP]

        image_guard._resolve = fake
        try:
            await safe_fetch_image(f"https://{netloc}/a.png", transport=no_request_transport(calls))
        finally:
            image_guard._resolve = original

    with pytest.raises(ImageGuardError) as info:
        run(go())
    assert info.value.error_category == "unsafe_url" and calls == []


@settings(max_examples=100, deadline=None)
@given(host=_hosts, ip=_bad_ips)
def test_property_redirect_to_unsafe_host_rejected(host, ip):
    """Feature: detective-board-redesign, Property 26: Unsafe image URLs are rejected."""
    seen: list[str] = []

    def handler(request):
        seen.append(request.headers["host"])
        return httpx.Response(302, headers={"location": "https://redirect-target.example/x.png"})

    async def go():
        original = image_guard._resolve

        async def fake(h, p):
            return [ip] if h == "redirect-target.example" else [PUBLIC_IP]

        image_guard._resolve = fake
        try:
            await safe_fetch_image(f"https://{host}/a.png", transport=httpx.MockTransport(handler))
        finally:
            image_guard._resolve = original

    with pytest.raises(ImageGuardError) as info:
        run(go())
    assert info.value.error_category == "unsafe_url"
    assert "redirect-target.example" not in seen
