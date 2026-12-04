"""Shared helpers for turning LLM chat output into validated Python values.

LLM output is untrusted data. These helpers never raise on bad model output;
they return ``None`` and log a structured, content-free message so callers can
fall back deterministically. Nothing here creates evidence: callers must still
validate parsed values against retrieved source material.
"""

from __future__ import annotations

import json
import logging
import re
from typing import Any

logger = logging.getLogger(__name__)

_FENCE_RE = re.compile(r"^```[a-zA-Z0-9_-]*\s*\n?(.*?)\n?```\s*$", re.DOTALL)
_TRAILING_COMMA_RE = re.compile(r",\s*([}\]])")


def _strip_fences(raw: str) -> str:
    raw = raw.strip()
    m = _FENCE_RE.match(raw)
    if m:
        return m.group(1).strip()
    if raw.startswith("```"):  # unterminated fence (e.g. truncated output)
        raw = raw.split("\n", 1)[1] if "\n" in raw else raw[3:]
    return raw.strip()


def extract_json(raw: Any, expected: type) -> Any | None:
    """Parse ``raw`` into a ``dict`` or ``list`` (``expected``), or return None.

    Tolerates markdown fences, prose before/after the JSON value, and trailing
    commas. Returns None for ``None``/empty/non-string input, malformed JSON,
    or a value of the wrong type (e.g. ``null`` or a list when a dict is
    expected).
    """
    if not isinstance(raw, str) or not raw.strip():
        return None
    text = _strip_fences(raw)
    opener = "{" if expected is dict else "["

    candidates = [text]
    start = text.find(opener)
    if start > 0:
        candidates.append(text[start:])
    for cand in list(candidates):
        repaired = _TRAILING_COMMA_RE.sub(r"\1", cand)
        if repaired != cand:
            candidates.append(repaired)

    decoder = json.JSONDecoder()
    for cand in candidates:
        try:
            value, _ = decoder.raw_decode(cand)
        except (json.JSONDecodeError, ValueError):
            continue
        if isinstance(value, expected):
            return value
    return None


def lenient_flat_object(raw: Any, keys: list[str]) -> dict[str, Any] | None:
    """Recover a flat JSON object whose string values contain unescaped quotes.

    News excerpts are full of quotation marks, and models frequently forget to
    escape them (``"quoted_sentence": "He said "no" twice."``), which makes
    ``json.loads`` fail with "Expecting ',' delimiter". ``keys`` lists the
    expected keys in the order the model was asked to emit them. Each value is
    taken as the text between its key and the next key. Returns None if no
    listed key is found.
    """
    if not isinstance(raw, str) or not raw.strip():
        return None
    text = _strip_fences(raw)

    found: list[tuple[int, int, str]] = []  # (key_start, value_start, key)
    for key in keys:
        m = re.search(r'"%s"\s*:\s*' % re.escape(key), text)
        if m:
            found.append((m.start(), m.end(), key))
    if not found:
        return None
    found.sort()

    result: dict[str, Any] = {}
    for idx, (_, value_start, key) in enumerate(found):
        end = found[idx + 1][0] if idx + 1 < len(found) else len(text)
        chunk = text[value_start:end].strip()
        chunk = chunk.rstrip("}").rstrip().rstrip(",").rstrip()
        if chunk.startswith('"'):
            body = chunk[1:]
            if body.endswith('"'):
                body = body[:-1]
            result[key] = body.replace('\\"', '"').replace("\\n", " ").strip()
        elif chunk in ("true", "false"):
            result[key] = chunk == "true"
        elif chunk == "null":
            result[key] = None
        else:
            result[key] = chunk
    return result


def message_content(response: Any) -> str | None:
    """Return ``response.choices[0].message.content`` or None if absent."""
    try:
        content = response.choices[0].message.content
    except (AttributeError, IndexError, KeyError, TypeError):
        return None
    return content if isinstance(content, str) else None


async def chat_json(
    client: Any,
    *,
    stage: str,
    messages: list[dict[str, str]],
    expected: type,
    max_tokens: int,
    temperature: float,
    attempts: int = 2,
    lenient_keys: list[str] | None = None,
    model: str = "openai/gpt-oss-20b",
    reasoning_effort: str = "low",
) -> Any | None:
    """Call an async Groq-style client and return parsed JSON, or None.

    Retries once on API errors, empty content, or unparseable content. Logs
    only the stage, attempt and error category, never prompts or responses.
    """
    kwargs: dict[str, Any] = {
        "model": model,
        "messages": messages,
        "temperature": temperature,
        "max_tokens": max_tokens,
        # gpt-oss spends tokens reasoning before answering; keep that small so
        # the JSON is not starved or returned empty.
        "reasoning_effort": reasoning_effort,
    }
    if expected is dict:
        kwargs["response_format"] = {"type": "json_object"}

    for attempt in range(1, attempts + 1):
        try:
            response = await client.chat.completions.create(**kwargs)
        except Exception as exc:  # noqa: BLE001
            logger.warning(
                "llm_call_failed stage=%s attempt=%d category=api_error error=%s",
                stage, attempt, type(exc).__name__,
            )
            continue

        content = message_content(response)
        if not content or not content.strip():
            logger.warning(
                "llm_bad_response stage=%s attempt=%d category=empty", stage, attempt
            )
            continue

        parsed = extract_json(content, expected)
        if parsed is not None:
            return parsed
        if lenient_keys and expected is dict:
            parsed = lenient_flat_object(content, lenient_keys)
            if parsed:
                logger.info(
                    "llm_lenient_parse stage=%s attempt=%d length=%d",
                    stage, attempt, len(content),
                )
                return parsed
        logger.warning(
            "llm_bad_response stage=%s attempt=%d category=malformed_json length=%d",
            stage, attempt, len(content),
        )
    return None
