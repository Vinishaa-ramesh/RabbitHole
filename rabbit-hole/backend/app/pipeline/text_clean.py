"""Deterministic local paste filter for story text.

Pure string processing: it removes conservative, line-anchored, length-limited
boilerplate (advertisement markers, cookie notices, subscription prompts,
sharing/navigation lines, sign-up consent lines) and collapses blank-line runs.
Clean input is returned byte-for-byte unchanged and the function is idempotent.

The frontend mirror lives in ``frontend/src/lib/textFilter.ts``; keep the two in
sync (both are tested against ``tests/fixtures/text_filter_cases.json``).
"""
from __future__ import annotations

import re

_URL_PATTERN = re.compile(r"^https?://", re.IGNORECASE)

_SEP = r"[\s.:!|•·\-–—*_()\[\]>»]*"

_AD_MARKER = re.compile(
    rf"^{_SEP}(advertisement|advertisements|sponsored|sponsored content|paid content|promoted){_SEP}$",
    re.IGNORECASE,
)

_COOKIE_TERM = re.compile(r"cookie|consent|gdpr", re.IGNORECASE)
_COOKIE_ACTION = re.compile(r"accept|agree|preferences|settings|policy|privacy", re.IGNORECASE)
_COOKIE_MAX = 240

_SUBSCRIBE_START = re.compile(
    r"^(subscribe|subscription|newsletter|sign up|sign in|log in|login|register|"
    r"already a subscriber|create a free account|get the newsletter|join our newsletter)\b",
    re.IGNORECASE,
)
_SUBSCRIBE_MAX = 120

_SHARE_NAV = re.compile(
    rf"^{_SEP}("
    r"share this( story| article| page)?|share on\b.{0,60}|share$|follow us\b.{0,60}|"
    r"read more\b.{0,80}|related articles?|more from\b.{0,80}|also read\b.{0,100}|"
    r"copy link|print|back to top|skip to (main )?content|menu"
    rf"){_SEP}$",
    re.IGNORECASE,
)

_SOCIAL_NAMES = {
    "facebook", "twitter", "x", "linkedin", "whatsapp", "email", "reddit",
    "pinterest", "instagram", "telegram", "tiktok", "youtube", "messenger",
}
_NAV_LABELS = {
    "home", "news", "world", "sports", "sport", "business", "politics", "opinion",
    "culture", "technology", "tech", "science", "health", "entertainment", "video",
    "videos", "weather", "travel", "lifestyle", "about", "contact", "search",
    "sign in", "log in", "subscribe", "menu",
}
_LIST_SPLIT = re.compile(r"\s*[|•·/,]\s*|\s{2,}")

_SIGNUP_TERM = re.compile(r"sign(ing)? up|subscrib\w*|register\w*", re.IGNORECASE)
_TERMS_TERM = re.compile(r"terms|privacy", re.IGNORECASE)
_SIGNUP_CONSENT_MAX = 240
_SIGNUP_CONSENT_START = re.compile(r"^(by |i agree|i have read)|you agree", re.IGNORECASE)


def is_url_input(text: str) -> bool:
    """Return True when the trimmed input starts with ``http://`` or ``https://``."""
    return bool(_URL_PATTERN.match(text.strip()))


_SOCIAL_SPLIT = re.compile(r"[\s|•·/,]+")


def _is_list_of(
    line: str, vocabulary: set[str], min_items: int, splitter: re.Pattern[str] = _LIST_SPLIT
) -> bool:
    parts = [p.strip(" .:").lower() for p in splitter.split(line) if p.strip(" .:")]
    if len(parts) < min_items:
        return False
    return all(p in vocabulary for p in parts)


def _is_boilerplate(line: str) -> bool:
    s = line.strip()
    if not s:
        return False
    if _AD_MARKER.match(s):
        return True
    if len(s) <= _COOKIE_MAX and _COOKIE_TERM.search(s) and _COOKIE_ACTION.search(s):
        return True
    if len(s) <= _SUBSCRIBE_MAX and _SUBSCRIBE_START.match(s):
        return True
    if _SHARE_NAV.match(s):
        return True
    bare = s.strip(" .:").lower()
    if bare in _SOCIAL_NAMES:
        return True
    if _is_list_of(s, _SOCIAL_NAMES, 2, _SOCIAL_SPLIT) or _is_list_of(s, _NAV_LABELS | _SOCIAL_NAMES, 2):
        return True
    if (
        len(s) <= _SIGNUP_CONSENT_MAX
        and _SIGNUP_TERM.search(s)
        and _TERMS_TERM.search(s)
        and _SIGNUP_CONSENT_START.search(s)
    ):
        return True
    return False


def filter_story_text(text: str) -> str:
    """Return ``text`` without boilerplate lines; clean text is returned unchanged."""
    lines = text.split("\n")
    kept: list[str] = []
    changed = False
    blank_run = 0
    for line in lines:
        if _is_boilerplate(line):
            changed = True
            continue
        if line.strip() == "":
            blank_run += 1
            if blank_run > 1:
                changed = True
                continue
        else:
            blank_run = 0
        kept.append(line)
    if not changed:
        return text
    while kept and kept[0].strip() == "":
        kept.pop(0)
    while kept and kept[-1].strip() == "":
        kept.pop()
    return "\n".join(kept)
