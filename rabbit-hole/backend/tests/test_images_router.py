"""Tests for GET /images/{image_id}. Validates: Requirement 3.9"""

from __future__ import annotations

import os

os.environ.setdefault("LLM_API_KEY", "test-key")
os.environ.setdefault("SEARCH_API_KEY", "test-key")

import pytest
from fastapi.testclient import TestClient

from app.main import app
from app.services.image_store import get_image_store

client = TestClient(app)


@pytest.mark.parametrize("ctype", ["image/jpeg", "image/png", "image/webp"])
def test_stored_image_served_with_safe_headers(ctype):
    image_id = get_image_store().put(b"bytes-" + ctype.encode(), ctype)
    resp = client.get(f"/images/{image_id}")
    assert resp.status_code == 200
    assert resp.content == b"bytes-" + ctype.encode()
    assert resp.headers["content-type"] == ctype
    assert resp.headers["x-content-type-options"] == "nosniff"
    assert "max-age" in resp.headers["cache-control"]


def test_unknown_image_id_is_404():
    resp = client.get("/images/does-not-exist")
    assert resp.status_code == 404


def test_image_id_is_random_and_unguessable_by_default():
    store = get_image_store()
    a, b = store.put(b"a", "image/png"), store.put(b"b", "image/png")
    assert a != b and len(a) >= 16
