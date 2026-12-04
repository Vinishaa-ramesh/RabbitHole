"""Image guard: SSRF-safe URL validation and size/type-limited image fetching.

``validate_image_url`` checks a URL before any request is made. ``safe_fetch_image``
downloads the image, following at most ``MAX_REDIRECTS`` redirects manually and
re-validating every hop. Failures raise ``ImageGuardError`` with an
``error_category`` of ``unsafe_url``, ``too_large``, ``not_image`` or ``fetch_failed``.

URLs are never logged with credentials or query strings; use ``redact_url``.
"""

from __future__ import annotations

import asyncio
import ipaddress
import logging
import socket
from dataclasses import dataclass
from urllib.parse import urljoin, urlsplit

import httpx

logger = logging.getLogger(__name__)

MAX_IMAGE_BYTES = 5 * 1024 * 1024
MAX_REDIRECTS = 3
TIMEOUT_SECONDS = 5.0
ALLOWED_CONTENT_TYPES = frozenset({"image/jpeg", "image/png", "image/webp"})

_REDIRECT_STATUSES = frozenset({301, 302, 303, 307, 308})
# Wikimedia's User-Agent policy requires contact information; without it requests
# fall into the "unidentified" rate-limit group (10 req/min) and get HTTP 429.
WIKIMEDIA_USER_AGENT = "RabbitHole/1.0 (https://github.com/Vinishaa-ramesh/RabbitHole) python-httpx"
_USER_AGENT = WIKIMEDIA_USER_AGENT

ERROR_CATEGORIES = ("unsafe_url", "too_large", "not_image", "fetch_failed")

_IPAddress = ipaddress.IPv4Address | ipaddress.IPv6Address


class ImageGuardError(Exception):
    """Raised when an image URL is rejected or the image cannot be fetched."""

    def __init__(self, error_category: str, message: str = "") -> None:
        if error_category not in ERROR_CATEGORIES:
            raise ValueError(f"Unknown error_category: {error_category!r}")
        self.error_category = error_category
        super().__init__(message or error_category)


@dataclass(frozen=True)
class ValidatedTarget:
    """A URL that passed validation, with the addresses it resolved to."""

    url: str
    host: str
    port: int
    addresses: tuple[str, ...]


@dataclass(frozen=True)
class FetchedImage:
    """Validated image bytes. ``final_url`` has no credentials by construction."""

    content: bytes
    content_type: str
    final_url: str


def redact_url(url: str) -> str:
    """Return ``scheme://host/path`` only: no credentials, query or fragment."""
    try:
        parts = urlsplit(url)
        host = parts.hostname or ""
        return f"{parts.scheme}://{host}{parts.path}"
    except ValueError:
        return "<invalid-url>"


def _is_blocked_address(ip: _IPAddress) -> bool:
    if isinstance(ip, ipaddress.IPv6Address) and ip.ipv4_mapped is not None:
        ip = ip.ipv4_mapped
    return (
        ip.is_private
        or ip.is_loopback
        or ip.is_link_local
        or ip.is_multicast
        or ip.is_reserved
        or ip.is_unspecified
        or not ip.is_global
    )


async def _resolve(host: str, port: int) -> list[str]:
    """Resolve ``host`` to IP address strings. Patched in tests."""
    loop = asyncio.get_running_loop()
    infos = await loop.getaddrinfo(host, port, type=socket.SOCK_STREAM)
    return list(dict.fromkeys(info[4][0] for info in infos))


async def validate_image_url(url: str) -> ValidatedTarget:
    """Validate ``url`` without fetching it.

    Requires HTTPS, no embedded credentials, port 443, and a host whose every
    resolved address is public.

    Raises:
        ImageGuardError: ``unsafe_url`` for any violation, ``fetch_failed`` if
            the host cannot be resolved.
    """
    if not isinstance(url, str) or not url or len(url) > 2048:
        raise ImageGuardError("unsafe_url", "Invalid image URL")
    try:
        parts = urlsplit(url)
        port = parts.port or 443
    except ValueError as exc:
        raise ImageGuardError("unsafe_url", "Malformed image URL") from exc

    if parts.scheme.lower() != "https":
        raise ImageGuardError("unsafe_url", "Image URL must use HTTPS")
    if parts.username is not None or parts.password is not None:
        raise ImageGuardError("unsafe_url", "Image URL must not contain credentials")
    host = parts.hostname
    if not host:
        raise ImageGuardError("unsafe_url", "Image URL has no host")
    if port != 443:
        raise ImageGuardError("unsafe_url", "Image URL must use port 443")

    try:
        addresses = await _resolve(host, port)
    except (OSError, UnicodeError) as exc:
        raise ImageGuardError("fetch_failed", "Host could not be resolved") from exc
    if not addresses:
        raise ImageGuardError("fetch_failed", "Host could not be resolved")

    for addr in addresses:
        try:
            ip = ipaddress.ip_address(addr.split("%", 1)[0])
        except ValueError as exc:
            raise ImageGuardError("unsafe_url", "Unparseable resolved address") from exc
        if _is_blocked_address(ip):
            raise ImageGuardError("unsafe_url", "Image host resolves to a non-public address")

    return ValidatedTarget(url=url, host=host, port=port, addresses=tuple(addresses))


def _pinned_request(target: ValidatedTarget) -> tuple[str, dict[str, str], dict[str, str]]:
    """Build a request that connects to the validated IP, preventing DNS rebinding.

    TLS verification and SNI still use the original hostname.
    """
    parts = urlsplit(target.url)
    ip = target.addresses[0].split("%", 1)[0]
    netloc = f"[{ip}]" if ":" in ip else ip
    pinned = parts._replace(netloc=netloc).geturl()
    headers = {"Host": target.host, "User-Agent": _USER_AGENT, "Accept": "image/jpeg,image/png,image/webp"}
    return pinned, headers, {"sni_hostname": target.host}


async def _read_limited(response: httpx.Response) -> bytes:
    declared = response.headers.get("content-length")
    if declared is not None:
        try:
            if int(declared) > MAX_IMAGE_BYTES:
                raise ImageGuardError("too_large", "Image exceeds size limit")
        except ValueError:
            pass
    buf = bytearray()
    async for chunk in response.aiter_bytes():
        buf.extend(chunk)
        if len(buf) > MAX_IMAGE_BYTES:
            raise ImageGuardError("too_large", "Image exceeds size limit")
    return bytes(buf)


async def safe_fetch_image(
    url: str,
    *,
    transport: httpx.AsyncBaseTransport | None = None,
) -> FetchedImage:
    """Fetch an image from ``url`` with SSRF, type and size protections.

    Raises:
        ImageGuardError: with ``error_category`` ``unsafe_url``, ``too_large``,
            ``not_image`` or ``fetch_failed``.
    """
    current = url
    try:
        async with httpx.AsyncClient(
            follow_redirects=False,
            timeout=httpx.Timeout(TIMEOUT_SECONDS),
            transport=transport,
        ) as client:
            for hop in range(MAX_REDIRECTS + 1):
                target = await validate_image_url(current)
                request_url, headers, extensions = _pinned_request(target)
                request = client.build_request("GET", request_url, headers=headers, extensions=extensions)
                response = await client.send(request, stream=True)
                try:
                    if response.status_code in _REDIRECT_STATUSES:
                        location = response.headers.get("location")
                        if not location:
                            raise ImageGuardError("fetch_failed", "Redirect without Location")
                        if hop >= MAX_REDIRECTS:
                            raise ImageGuardError("fetch_failed", "Too many redirects")
                        current = urljoin(current, location)
                        continue
                    if response.status_code != 200:
                        raise ImageGuardError("fetch_failed", f"HTTP {response.status_code}")
                    content_type = response.headers.get("content-type", "").split(";", 1)[0].strip().lower()
                    if content_type not in ALLOWED_CONTENT_TYPES:
                        raise ImageGuardError("not_image", "Unsupported content type")
                    content = await _read_limited(response)
                    return FetchedImage(content=content, content_type=content_type, final_url=current)
                finally:
                    await response.aclose()
    except ImageGuardError as exc:
        logger.warning(
            "image_guard rejected url=%s error_category=%s",
            redact_url(current),
            exc.error_category,
        )
        raise
    except (httpx.HTTPError, OSError) as exc:
        logger.warning(
            "image_guard fetch failed url=%s error_category=fetch_failed error_type=%s",
            redact_url(current),
            type(exc).__name__,
        )
        raise ImageGuardError("fetch_failed", "Image fetch failed") from None
    raise ImageGuardError("fetch_failed", "Too many redirects")  # pragma: no cover
