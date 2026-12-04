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


# ---------------------------------------------------------------------------
# Task 1.5: "My notes" section in the export (Requirements 9.7, 9.11)
# ---------------------------------------------------------------------------


def _payload_with_notes(notes: list[dict]) -> dict:
    return {**SAMPLE_PAYLOAD, "notes": notes}


def _html_for(payload: dict) -> str:
    from app.models.schema import PipelineResult
    from app.services.pdf_export import _build_html

    return _build_html(PipelineResult.model_validate(payload))


def test_notes_section_rendered_after_sources_and_labelled_user_written():
    """Notes appear after All Sources, labelled user-written, not as evidence.

    Validates: Requirements 9.7, 9.11
    """
    html_out = _html_for(
        _payload_with_notes(
            [{"id": "n1", "text": "Check the staffing records", "created_at": "2024-01-01T00:00:00Z"}]
        )
    )
    assert "My notes" in html_out
    assert "user-written" in html_out
    assert "not sourced evidence" in html_out
    assert html_out.index("All Sources") < html_out.index("My notes")
    assert "Check the staffing records" in html_out


def test_note_markup_is_escaped():
    """HTML/script markup in note text is escaped, never rendered.

    Validates: Requirements 9.7
    """
    html_out = _html_for(
        _payload_with_notes(
            [
                {
                    "id": "n1",
                    "text": "<script>alert('x')</script><b>bold</b>",
                    "created_at": "2024-01-01T00:00:00Z",
                }
            ]
        )
    )
    assert "<script>alert" not in html_out
    assert "<b>bold</b>" not in html_out
    assert "&lt;script&gt;" in html_out
    assert "&lt;b&gt;bold&lt;/b&gt;" in html_out


def test_attached_note_shows_card_title_and_unattached_does_not():
    """A note attached to a card shows that card's title; others say not attached.

    Validates: Requirements 9.7
    """
    html_out = _html_for(
        _payload_with_notes(
            [
                {"id": "n1", "text": "a", "created_at": "2024-01-01T00:00:00Z", "card_id": "card-1"},
                {"id": "n2", "text": "b", "created_at": "2024-01-01T00:00:00Z"},
            ]
        )
    )
    notes_part = html_out[html_out.index("My notes") :]
    assert "Attached to card: Factory Inspection Skipped" in notes_part
    assert "Not attached to a card" in notes_part


def test_attached_note_card_title_is_escaped():
    """Card titles shown in the notes section are escaped."""
    payload = _payload_with_notes(
        [{"id": "n1", "text": "a", "created_at": "2024-01-01T00:00:00Z", "card_id": "card-1"}]
    )
    payload["cards"] = [{**SAMPLE_PAYLOAD["cards"][0], "title": "T<i>x</i>"}]
    notes_part = _html_for(payload)
    notes_part = notes_part[notes_part.index("My notes") :]
    assert "T&lt;i&gt;x&lt;/i&gt;" in notes_part


def test_html_without_notes_has_no_notes_section():
    html_out = _html_for(SAMPLE_PAYLOAD)
    assert "My notes" not in html_out


def test_pdf_export_with_notes_succeeds_and_passes_notes_to_renderer(client: TestClient, stub_render_pdf):
    """Endpoint accepts notes and forwards them to the renderer."""
    payload = _payload_with_notes(
        [{"id": "n1", "text": "hello", "created_at": "2024-01-01T00:00:00Z", "card_id": "card-1"}]
    )
    response = client.post("/export/pdf", json=payload)
    assert response.status_code == 200
    passed = stub_render_pdf.call_args.args[0]
    assert [n.text for n in passed.notes] == ["hello"]


def test_pdf_export_without_notes_still_succeeds(client: TestClient, stub_render_pdf):
    """Requests with no notes field (or empty list) still succeed.

    Validates: Requirements 9.7
    """
    assert client.post("/export/pdf", json=SAMPLE_PAYLOAD).status_code == 200
    assert client.post("/export/pdf", json=_payload_with_notes([])).status_code == 200


# ---------------------------------------------------------------------------
# Task 12.5: the map / location-marker feature is removed (Requirements 7.1-7.11)
# ---------------------------------------------------------------------------

_LEGACY_MARKERS = [{"id": "m1", "card_id": "card-1", "position": {"x": 3, "y": 4}}]


def test_pdf_html_contains_no_map_image_marker_or_marker_section():
    """The exported HTML has no map backdrop, marker or marker section.

    Validates: Requirements 7.3, 7.6, 7.7
    """
    html_out = _html_for(_payload_with_notes([{"id": "n1", "text": "a", "created_at": "2024-01-01T00:00:00Z"}]))
    lowered = html_out.lower()
    assert "marker" not in lowered
    assert "place on map" not in lowered
    assert "<img" not in lowered
    assert "map" not in lowered.replace("sitemap", "")


def test_pdf_export_with_legacy_marker_data_still_succeeds_and_ignores_it(client: TestClient, stub_render_pdf):
    """A request carrying legacy marker data succeeds and the data never reaches the renderer.

    Validates: Requirements 7.7, 11.20
    """
    payload = {**SAMPLE_PAYLOAD, "location_markers": _LEGACY_MARKERS, "locationMarkers": _LEGACY_MARKERS}
    response = client.post("/export/pdf", json=payload)
    assert response.status_code == 200
    passed = stub_render_pdf.call_args.args[0]
    dumped = passed.model_dump()
    assert "location_markers" not in dumped
    assert "locationMarkers" not in dumped

    html_out = _html_for(payload)
    assert "marker" not in html_out.lower()
