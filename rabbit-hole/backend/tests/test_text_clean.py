"""Bug-condition exploration tests for the deterministic local paste filter (refinement 1.5).

Expected to FAIL on unfixed code: ``app.pipeline.text_clean`` does not exist.

**Validates: Requirements 2.5, 3.7**
"""

from __future__ import annotations

import importlib

from hypothesis import given, settings
from hypothesis import strategies as st

ARTICLE = (
    "Alice Smith founded Acme Corp in 2010.\n"
    "The company later moved to Paris, where Bob Jones joined the board.\n"
)


def _filter(text: str) -> str:
    return importlib.import_module("app.pipeline.text_clean").filter_story_text(text)


def test_clean_text_passes_through_byte_for_byte():
    for text in (ARTICLE, ARTICLE.replace("\n", "\r\n"), ARTICLE + "  \t", "single line article text only"):
        assert _filter(text) == text


def test_advertisement_marker_lines_removed():
    out = _filter("Advertisement\n" + ARTICLE + "Sponsored Content\n")
    assert "Advertisement" not in out and "Sponsored" not in out
    assert "Alice Smith founded Acme Corp in 2010." in out


def test_cookie_consent_notice_removed():
    out = _filter("We use cookies to improve your experience. Accept all\n" + ARTICLE)
    assert "cookies" not in out.lower()


def test_subscription_prompt_removed():
    out = _filter(ARTICLE + "Subscribe to our newsletter\nAlready a subscriber? Log in\n")
    assert "newsletter" not in out.lower() and "subscriber" not in out.lower()


def test_sharing_navigation_lines_removed():
    out = _filter("Skip to content\nShare this\nCopy link\n" + ARTICLE + "Back to top\nRelated articles\n")
    for junk in ("Skip to content", "Share this", "Copy link", "Back to top", "Related articles"):
        assert junk not in out


def test_excessive_blank_lines_collapsed():
    out = _filter("First paragraph here.\n\n\n\n\nSecond paragraph here.\n")
    assert "\n\n\n" not in out


def test_normal_prose_containing_keywords_is_not_removed():
    text = "The advertisement campaign was praised, and readers subscribe to the paper in large numbers.\n"
    assert _filter(text) == text


def test_filter_is_idempotent_on_banner_text():
    raw = "Advertisement\nWe use cookies. Accept all\n\n\n\n" + ARTICLE + "Share this\n"
    once = _filter(raw)
    assert _filter(once) == once


@settings(max_examples=25, deadline=None)
@given(st.text(max_size=300))
def test_property_filter_idempotent(text):
    """**Validates: Requirements 2.5**"""
    once = _filter(text)
    assert _filter(once) == once


def test_text_clean_module_has_no_llm_or_network_imports():
    mod = importlib.import_module("app.pipeline.text_clean")
    src = open(mod.__file__, encoding="utf-8").read()
    for banned in ("groq", "openai", "httpx", "requests", "urllib.request", "socket"):
        assert banned not in src


# --- Task 4 additions: length boundary, URL bypass, per-family coverage ---------

def test_filtered_length_boundary_49_vs_50():
    body = "x" * 50
    banners = "Advertisement\nWe use cookies. Accept all\n"
    assert len(_filter(banners + body[:49]).strip()) == 49
    assert len(_filter(banners + body).strip()) == 50


def test_url_input_detection_and_bypass():
    mod = importlib.import_module("app.pipeline.text_clean")
    assert mod.is_url_input("https://example.com/story") is True
    assert mod.is_url_input("http://example.com/story") is True
    assert mod.is_url_input("see https://example.com/story for more text here") is False


def test_signup_consent_line_removed():
    out = _filter(ARTICLE + "Sign up to our newsletter. By signing up you agree to our Terms and Privacy Policy.\n")
    assert "Terms" not in out and "Privacy" not in out


@settings(max_examples=40, deadline=None)
@given(st.lists(st.sampled_from(["Alice founded Acme in 2010.", "Bob joined later on.", "", "  indented line"]), max_size=8))
def test_property_clean_text_without_banner_lines_is_identity_unless_blank_runs(lines):
    """**Validates: Requirements 3.7**"""
    text = "\n".join(lines)
    # Two or more consecutive blank lines are collapsed by design.
    has_blank_run = any(a == "" and b == "" for a, b in zip(lines, lines[1:]))
    out = _filter(text)
    if not has_blank_run:
        assert out == text
