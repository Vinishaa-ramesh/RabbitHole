"""Unit tests for ArticleFetcher."""

import pytest
import httpx
import respx

from app.pipeline.article_fetcher import ArticleFetcher, ArticleFetchError


@pytest.mark.anyio
@respx.mock
async def test_http_error_raises():
    """HTTP 404 response raises ArticleFetchError with reason 'http_error'."""
    respx.get("https://example.com/article").mock(
        return_value=httpx.Response(404)
    )
    fetcher = ArticleFetcher()
    with pytest.raises(ArticleFetchError) as exc_info:
        await fetcher.fetch("https://example.com/article")
    assert exc_info.value.reason == "http_error"


@pytest.mark.anyio
@respx.mock
async def test_empty_body_raises():
    """A page with no extractable text raises ArticleFetchError with reason 'empty'."""
    respx.get("https://example.com/empty").mock(
        return_value=httpx.Response(200, text="<html><body></body></html>")
    )
    fetcher = ArticleFetcher()
    with pytest.raises(ArticleFetchError) as exc_info:
        await fetcher.fetch("https://example.com/empty")
    assert exc_info.value.reason == "empty"


@pytest.mark.anyio
@respx.mock
async def test_paywall_raises():
    """A page containing paywall indicators raises ArticleFetchError with reason 'paywall'."""
    paywall_html = """
    <html><body>
    <p>This content is for subscribers only. Subscribe to continue reading.</p>
    <p>Sign in to read the full article.</p>
    </body></html>
    """
    respx.get("https://example.com/paywalled").mock(
        return_value=httpx.Response(200, text=paywall_html)
    )
    fetcher = ArticleFetcher()
    with pytest.raises(ArticleFetchError) as exc_info:
        await fetcher.fetch("https://example.com/paywalled")
    assert exc_info.value.reason == "paywall"


@pytest.mark.anyio
@respx.mock
async def test_successful_fetch_returns_text():
    """A normal article page returns non-empty extracted text."""
    paragraph = (
        "The city council met on Tuesday to discuss the new transit plan. "
        "Officials said the proposal would expand bus service across several districts. "
        "Residents spoke during the public comment period about costs and schedules. "
    )
    html = (
        "<html><head><title>Council debates transit</title></head><body><article>"
        "<h1>Council debates transit plan</h1>"
        + "".join(f"<p>{paragraph}</p>" for _ in range(5))
        + "</article></body></html>"
    )
    respx.get("https://example.com/news").mock(
        return_value=httpx.Response(200, text=html)
    )
    text = await ArticleFetcher().fetch("https://example.com/news")
    assert text.strip()
    assert "transit plan" in text
