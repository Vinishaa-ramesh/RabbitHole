"""Integration tests for POST /export/pdf (Requirement 7.5)."""

from __future__ import annotations

import time
from unittest.mock import patch

import pytest
from fastapi.testclient import TestClient

from app.main import app

# ---------------------------------------------------------------------------
# Minimal valid investigation file payload (matches PipelineResult schema)
# ---------------------------------------------------------------------------

SAMPLE_PAYLOAD = {
    "session_id": "test-session-001",
    "cards": [
        {
            "id": "card-1",
            "type": "event",
            "title": "Factory Inspection Skipped",
            "body": "An inspection that should have flagged the fault was postponed.",
            "date": "2023-05-10",
            "source_id": "src-1",
            "is_turning_point": True,
            "is_ghost": False,
        }
    ],
    "links": [
        {
            "id": "link-1",
            "source_card_id": "card-1",
            "target_card_id": "card-1",
            "label": "preceded",
            "source_id": "src-1",
            "is_user_guess": False,
        }
    ],
    "sources": [
        {
            "id": "src-1",
            "url": "https://example.com/article",
            "excerpt": "An inspection was postponed due to staffing shortages.",
            "publication_date": "2023-05-10",
        }
    ],
    "trail": ["card-1"],
    "turning_point": {
        "card_id": "card-1",
        "explanation": "This is a possible turning point where a different decision could have changed the outcome.",
        "source_id": "src-1",
    },
    "runner_ups": [],
}


FAKE_PDF = b"%PDF-1.4 fake pdf bytes"


@pytest.fixture
def client():
    with TestClient(app) as c:
        yield c


@pytest.fixture
def stub_render_pdf():
    """Patch render_pdf in the router's namespace so weasyprint is never called."""
    with patch("app.routers.export.render_pdf", return_value=FAKE_PDF) as mock:
        yield mock


def test_pdf_export_returns_pdf_content_type(client: TestClient, stub_render_pdf):
    """POST /export/pdf returns Content-Type: application/pdf."""
    response = client.post("/export/pdf", json=SAMPLE_PAYLOAD)
    assert response.status_code == 200
    assert response.headers["content-type"] == "application/pdf"


def test_pdf_export_returns_non_empty_body(client: TestClient, stub_render_pdf):
    """The PDF response body is non-empty bytes."""
    response = client.post("/export/pdf", json=SAMPLE_PAYLOAD)
    assert len(response.content) > 0
    assert response.content == FAKE_PDF


def test_pdf_export_content_disposition(client: TestClient, stub_render_pdf):
    """Response includes a Content-Disposition attachment header."""
    response = client.post("/export/pdf", json=SAMPLE_PAYLOAD)
    assert "attachment" in response.headers.get("content-disposition", "")
    assert "investigation-file.pdf" in response.headers.get("content-disposition", "")


def test_pdf_export_timeout_returns_504(client: TestClient):
    """When rendering exceeds 30 s, the endpoint returns HTTP 504."""
    import asyncio

    with patch("app.routers.export.asyncio.wait_for", side_effect=asyncio.TimeoutError):
        response = client.post("/export/pdf", json=SAMPLE_PAYLOAD)

    assert response.status_code == 504


def test_pdf_export_completes_within_30_seconds(client: TestClient, stub_render_pdf):
    """Integration timing check: response arrives in well under 30 seconds."""
    start = time.monotonic()
    response = client.post("/export/pdf", json=SAMPLE_PAYLOAD)
    elapsed = time.monotonic() - start

    assert response.status_code == 200
    assert elapsed < 30.0, f"PDF export took {elapsed:.1f}s, expected < 30s"


def test_pdf_export_invalid_payload_returns_422(client: TestClient):
    """A missing required field yields HTTP 422 Unprocessable Entity."""
    response = client.post("/export/pdf", json={"session_id": "only-this"})
    assert response.status_code == 422


# ---------------------------------------------------------------------------
# Task 25.2 additions: real renderer and slow-renderer timeout path
# ---------------------------------------------------------------------------


def _weasyprint_available() -> tuple[bool, str]:
    try:
        import weasyprint  # noqa: F401
    except Exception as exc:  # ImportError or OSError for missing system libs
        return False, f"{type(exc).__name__}: {exc}"
    return True, ""


_WP_OK, _WP_REASON = _weasyprint_available()


@pytest.mark.skipif(not _WP_OK, reason=f"weasyprint unavailable: {_WP_REASON}")
def test_pdf_export_real_render_is_valid_pdf_within_30s(client: TestClient):
    """Unmocked render: application/pdf, body starts with %PDF, under 30 s.

    Validates: Requirements 7.5
    """
    start = time.monotonic()
    response = client.post("/export/pdf", json=SAMPLE_PAYLOAD)
    elapsed = time.monotonic() - start

    assert response.status_code == 200
    assert response.headers["content-type"] == "application/pdf"
    assert response.content.startswith(b"%PDF")
    assert elapsed < 30.0


def test_pdf_export_body_starts_with_pdf_magic(client: TestClient, stub_render_pdf):
    """Response body passes through renderer bytes starting with %PDF."""
    response = client.post("/export/pdf", json=SAMPLE_PAYLOAD)
    assert response.content.startswith(b"%PDF")


def test_pdf_export_slow_renderer_returns_504(client: TestClient, monkeypatch):
    """A renderer slower than the timeout yields 504 (timeout shortened for speed).

    Validates: Requirements 7.5
    """
    import asyncio

    import app.routers.export as export_module

    def slow_render(_result):
        time.sleep(1.0)
        return FAKE_PDF

    real_wait_for = asyncio.wait_for

    async def short_wait_for(fut, timeout):
        return await real_wait_for(fut, timeout=0.1)

    monkeypatch.setattr(export_module, "render_pdf", slow_render)
    monkeypatch.setattr(export_module.asyncio, "wait_for", short_wait_for)

    response = client.post("/export/pdf", json=SAMPLE_PAYLOAD)
    assert response.status_code == 504
