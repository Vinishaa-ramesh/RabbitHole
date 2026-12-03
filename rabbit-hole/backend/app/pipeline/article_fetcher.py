"""ArticleFetcher: server-side URL fetching and article text extraction."""

from __future__ import annotations

import httpx
import trafilatura


class ArticleFetchError(Exception):
    """Raised when article content cannot be retrieved."""

    REASONS = ("empty", "http_error", "paywall")

    def __init__(self, reason: str, message: str = "") -> None:
        if reason not in self.REASONS:
            raise ValueError(f"Unknown reason: {reason!r}")
        self.reason = reason
        super().__init__(message or reason)


# User-Agent string that resembles a real browser request.
_USER_AGENT = (
    "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) "
    "AppleWebKit/537.36 (KHTML, like Gecko) "
    "Chrome/124.0.0.0 Safari/537.36"
)

# Simple list of domains known to be hard-paywalled.
_PAYWALL_INDICATORS = [
    "subscribe", "subscription required", "subscriber-only",
    "sign in to read", "create a free account to continue",
]


class ArticleFetcher:
    """Fetch and extract article text from a public URL."""

    async def fetch(self, url: str) -> str:
        """Return extracted article text.

        Raises:
            ArticleFetchError: with reason ``"http_error"``, ``"empty"``, or
                ``"paywall"`` depending on the failure mode.
        """
        async with httpx.AsyncClient(
            follow_redirects=True,
            timeout=20.0,
            headers={"User-Agent": _USER_AGENT},
        ) as client:
            try:
                response = await client.get(url)
            except httpx.HTTPError as exc:
                raise ArticleFetchError("http_error", str(exc)) from exc

        if response.status_code >= 400:
            raise ArticleFetchError(
                "http_error",
                f"HTTP {response.status_code} for {url}",
            )

        raw_html = response.text

        # Detect soft paywalls before extraction.
        lower = raw_html.lower()
        if any(indicator in lower for indicator in _PAYWALL_INDICATORS):
            raise ArticleFetchError("paywall", f"Paywall detected at {url}")

        text = trafilatura.extract(raw_html, include_comments=False, include_tables=False)

        if not text or not text.strip():
            raise ArticleFetchError("empty", f"No article content found at {url}")

        return text
