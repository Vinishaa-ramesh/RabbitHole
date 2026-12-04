"""Shared case table for the paste filter (mirrored by frontend/tests/textFilter.test.ts).

**Validates: Requirements 2.5, 3.7**
"""
from __future__ import annotations

import json
from pathlib import Path

import pytest

from app.pipeline.text_clean import filter_story_text

CASES = json.loads((Path(__file__).parent / "fixtures" / "text_filter_cases.json").read_text(encoding="utf-8"))


@pytest.mark.parametrize("case", CASES, ids=[c["name"] for c in CASES])
def test_shared_case_table(case):
    assert filter_story_text(case["input"]) == case["output"]
