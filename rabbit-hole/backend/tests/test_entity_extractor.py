"""Unit tests for EntityExtractor."""

from __future__ import annotations

import json
from unittest.mock import MagicMock, patch

import pytest

from app.pipeline.entity_extractor import Entity, EntityExtractor


def _make_mock_client(content: str):
    """Return a Groq client mock whose completions.create returns *content*."""
    mock_choice = MagicMock()
    mock_choice.message.content = content
    mock_response = MagicMock()
    mock_response.choices = [mock_choice]
    mock_client = MagicMock()
    mock_client.chat.completions.create.return_value = mock_response
    return mock_client


def test_extract_returns_entity_list():
    """extract() parses a valid JSON array and returns Entity objects."""
    payload = json.dumps([
        {"name": "Alice Smith", "type": "person", "context": "CEO of Acme"},
        {"name": "Acme Corp", "type": "organization", "context": "tech company"},
        {"name": "New York", "type": "place", "context": "incident location"},
        {"name": "2024 merger", "type": "event", "context": "acquisition deal"},
    ])

    with patch("app.pipeline.entity_extractor.Groq") as MockGroq:
        MockGroq.return_value = _make_mock_client(payload)
        extractor = EntityExtractor(api_key="test-key")
        entities = extractor.extract("Some story text about Alice Smith.")

    assert len(entities) == 4
    assert all(isinstance(e, Entity) for e in entities)

    names = [e.name for e in entities]
    assert "Alice Smith" in names
    assert "Acme Corp" in names


def test_extract_valid_entity_types():
    """All returned entities have one of the four valid types."""
    payload = json.dumps([
        {"name": "Bob", "type": "person", "context": "witness"},
        {"name": "City Hall", "type": "place", "context": "location"},
    ])

    with patch("app.pipeline.entity_extractor.Groq") as MockGroq:
        MockGroq.return_value = _make_mock_client(payload)
        extractor = EntityExtractor(api_key="test-key")
        entities = extractor.extract("Story text.")

    valid_types = {"person", "organization", "place", "event"}
    for entity in entities:
        assert entity.type in valid_types


def test_extract_strips_markdown_code_fences():
    """extract() strips ```json … ``` fences before parsing."""
    inner = json.dumps([{"name": "Eve", "type": "person", "context": "engineer"}])
    fenced = f"```json\n{inner}\n```"

    with patch("app.pipeline.entity_extractor.Groq") as MockGroq:
        MockGroq.return_value = _make_mock_client(fenced)
        extractor = EntityExtractor(api_key="test-key")
        entities = extractor.extract("Story text.")

    assert len(entities) == 1
    assert entities[0].name == "Eve"


def test_extract_returns_empty_list_on_bad_json():
    """extract() returns [] instead of raising when LLM returns invalid JSON."""
    with patch("app.pipeline.entity_extractor.Groq") as MockGroq:
        MockGroq.return_value = _make_mock_client("not valid json at all")
        extractor = EntityExtractor(api_key="test-key")
        entities = extractor.extract("Story text.")

    assert entities == []


def test_extract_returns_empty_list_on_empty_response():
    """extract() handles an empty string from the LLM without raising."""
    with patch("app.pipeline.entity_extractor.Groq") as MockGroq:
        MockGroq.return_value = _make_mock_client("")
        extractor = EntityExtractor(api_key="test-key")
        entities = extractor.extract("Story text.")

    assert entities == []


def test_entity_fields_are_populated():
    """Each Entity carries name, type, and context."""
    payload = json.dumps([
        {"name": "Carol", "type": "person", "context": "lead investigator"},
    ])

    with patch("app.pipeline.entity_extractor.Groq") as MockGroq:
        MockGroq.return_value = _make_mock_client(payload)
        extractor = EntityExtractor(api_key="test-key")
        entities = extractor.extract("Story text.")

    assert entities[0].name == "Carol"
    assert entities[0].type == "person"
    assert entities[0].context == "lead investigator"
