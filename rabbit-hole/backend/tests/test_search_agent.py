"""Unit tests for SearchAgent."""

from __future__ import annotations

from unittest.mock import MagicMock, patch

import pytest

from app.pipeline.entity_extractor import Entity
from app.pipeline.search_agent import SearchAgent, SearchResult, _is_blocked


# ---------------------------------------------------------------------------
# _is_blocked helper
# ---------------------------------------------------------------------------

def test_blocked_domains_are_filtered():
    """Known paywall domains are identified as blocked."""
    assert _is_blocked("https://www.wsj.com/article/something")
    assert _is_blocked("https://www.ft.com/content/abc")
    assert _is_blocked("https://www.nytimes.com/2024/01/01/story.html")
    assert _is_blocked("https://www.bloomberg.com/news/articles/x")
    assert _is_blocked("https://www.thetimes.co.uk/article/x")


def test_non_blocked_domain_is_allowed():
    """Non-paywalled domains pass through."""
    assert not _is_blocked("https://www.reuters.com/article/x")
    assert not _is_blocked("https://www.bbc.com/news/x")
    assert not _is_blocked("https://apnews.com/article/x")


# ---------------------------------------------------------------------------
# SearchAgent.search
# ---------------------------------------------------------------------------

def _make_tavily_response(results: list[dict]) -> dict:
    return {"results": results}


def _entity(name: str, context: str = "test context") -> Entity:
    return Entity(name=name, type="person", context=context)


def test_search_returns_results():
    """search() returns SearchResult objects for each Tavily result."""
    entities = [_entity("Alice Smith", "CEO of Acme")]
    tavily_response = _make_tavily_response([
        {"url": "https://reuters.com/story", "title": "Alice story", "content": "Some snippet."},
    ])

    with patch("app.pipeline.search_agent.TavilyClient") as MockTavily:
        mock_instance = MockTavily.return_value
        mock_instance.search.return_value = tavily_response

        agent = SearchAgent(api_key="test-key")
        results = agent.search(entities)

    assert len(results) == 1
    assert isinstance(results[0], SearchResult)
    assert results[0].url == "https://reuters.com/story"
    assert results[0].title == "Alice story"
    assert results[0].snippet == "Some snippet."


def test_search_filters_blocked_urls():
    """Results from blocked paywall domains are removed."""
    entities = [_entity("Bob Jones")]
    tavily_response = _make_tavily_response([
        {"url": "https://www.wsj.com/article/x", "title": "WSJ story", "content": "Snippet"},
        {"url": "https://www.reuters.com/article/y", "title": "Reuters story", "content": "OK snippet"},
    ])

    with patch("app.pipeline.search_agent.TavilyClient") as MockTavily:
        MockTavily.return_value.search.return_value = tavily_response

        agent = SearchAgent(api_key="test-key")
        results = agent.search(entities)

    assert len(results) == 1
    assert results[0].url == "https://www.reuters.com/article/y"


def test_search_deduplicates_urls():
    """The same URL returned for multiple entities appears only once."""
    entities = [_entity("Alice"), _entity("Bob")]
    shared_url = "https://apnews.com/shared-story"
    tavily_response = _make_tavily_response([
        {"url": shared_url, "title": "Shared story", "content": "Snippet"},
    ])

    with patch("app.pipeline.search_agent.TavilyClient") as MockTavily:
        MockTavily.return_value.search.return_value = tavily_response

        agent = SearchAgent(api_key="test-key")
        results = agent.search(entities)

    urls = [r.url for r in results]
    assert urls.count(shared_url) == 1


def test_search_handles_api_error_gracefully():
    """A Tavily API exception for one entity is logged but does not propagate."""
    entities = [_entity("Alice"), _entity("Bob")]

    def side_effect(query, max_results):
        # Fail on query content, not call order (searches now run concurrently).
        if "Alice" in query:
            raise RuntimeError("quota exceeded")
        return _make_tavily_response([
            {"url": "https://apnews.com/bob-story", "title": "Bob story", "content": "Snippet"},
        ])

    with patch("app.pipeline.search_agent.TavilyClient") as MockTavily:
        MockTavily.return_value.search.side_effect = side_effect

        agent = SearchAgent(api_key="test-key")
        results = agent.search(entities)

    # The second entity's result should still come through.
    assert len(results) == 1
    assert results[0].url == "https://apnews.com/bob-story"


def test_search_empty_entities_returns_empty():
    """Passing an empty entity list returns no results without calling Tavily."""
    with patch("app.pipeline.search_agent.TavilyClient") as MockTavily:
        agent = SearchAgent(api_key="test-key")
        results = agent.search([])

    assert results == []
    MockTavily.return_value.search.assert_not_called()


def test_search_constructs_query_from_name_and_context():
    """The query sent to Tavily combines entity name and context."""
    entities = [_entity("Climate Summit", "annual international meeting")]

    with patch("app.pipeline.search_agent.TavilyClient") as MockTavily:
        MockTavily.return_value.search.return_value = _make_tavily_response([])

        agent = SearchAgent(api_key="test-key")
        agent.search(entities)

    call_args = MockTavily.return_value.search.call_args
    query_sent = call_args[0][0]  # first positional arg
    assert "Climate Summit" in query_sent
    assert "annual international meeting" in query_sent


# ---------------------------------------------------------------------------
# Refinement 1.4 - bounded concurrency and request dedupe (exploration tests)
# **Validates: Requirements 2.4**
# ---------------------------------------------------------------------------

import threading  # noqa: E402
import time  # noqa: E402


class _InstrumentedTavily:
    """Fake Tavily search that records max in-flight calls and the queries seen."""

    def __init__(self, delay: float = 0.05) -> None:
        self.delay = delay
        self.active = 0
        self.max_active = 0
        self.queries: list[str] = []
        self._lock = threading.Lock()

    def search(self, query, max_results=5):
        with self._lock:
            self.active += 1
            self.max_active = max(self.max_active, self.active)
            self.queries.append(query)
        time.sleep(self.delay)
        with self._lock:
            self.active -= 1
        return {"results": [{"url": f"https://apnews.com/{abs(hash(query))}", "title": "t", "content": "c"}]}


def test_searches_run_concurrently_within_bound_of_four():
    entities = [_entity(f"Entity{i}", f"context {i}") for i in range(8)]
    fake = _InstrumentedTavily()
    with patch("app.pipeline.search_agent.TavilyClient") as MockTavily:
        MockTavily.return_value.search.side_effect = fake.search
        SearchAgent(api_key="test-key").search(entities)
    assert len(fake.queries) == 8
    assert 2 <= fake.max_active <= 4, f"max in-flight searches: {fake.max_active}"


def test_identical_queries_issue_one_underlying_call():
    entities = [_entity("Alice", "same ctx"), _entity("Alice", "same ctx"), _entity("Bob", "other")]
    fake = _InstrumentedTavily(delay=0.0)
    with patch("app.pipeline.search_agent.TavilyClient") as MockTavily:
        MockTavily.return_value.search.side_effect = fake.search
        SearchAgent(api_key="test-key").search(entities)
    assert len(fake.queries) == 2, fake.queries


def test_search_results_keep_deterministic_query_order_when_concurrent():
    entities = [_entity(f"E{i}", "ctx") for i in range(6)]

    def side_effect(query, max_results=5):
        idx = int(query.split()[0][1:])
        time.sleep(0.03 * (6 - idx))  # earlier queries finish last
        return {"results": [{"url": f"https://apnews.com/{idx}", "title": "t", "content": "c"}]}

    with patch("app.pipeline.search_agent.TavilyClient") as MockTavily:
        MockTavily.return_value.search.side_effect = side_effect
        results = SearchAgent(api_key="test-key").search(entities)
    assert [r.url for r in results] == [f"https://apnews.com/{i}" for i in range(6)]
