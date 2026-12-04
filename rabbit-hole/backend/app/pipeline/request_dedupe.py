"""RequestDeduper: single-flight cache for identical pipeline requests.

Identical requests (same fingerprint) share one underlying call, whether the
duplicate arrives while the first is in flight or after it completed. The cache
is per pipeline run and bounded. Fingerprints are hashes; prompts are never
stored in logs.
"""
from __future__ import annotations

import asyncio
import hashlib
import json
from collections import OrderedDict
from collections.abc import Awaitable, Callable
from typing import Any


def fingerprint(stage: str, *parts: Any) -> str:
    """SHA-256 over the stage name and every prompt-affecting field."""
    payload = json.dumps([stage, *parts], ensure_ascii=False, sort_keys=True, default=str)
    return hashlib.sha256(payload.encode("utf-8")).hexdigest()


class RequestDeduper:
    def __init__(self, max_entries: int = 512) -> None:
        self._max = max_entries
        self._tasks: OrderedDict[str, asyncio.Task] = OrderedDict()
        self.hits = 0
        self.misses = 0

    @property
    def size(self) -> int:
        return len(self._tasks)

    def _make_room(self) -> bool:
        """Evict the oldest completed task. Return False if none can be evicted."""
        if len(self._tasks) < self._max:
            return True
        for key, task in self._tasks.items():
            if task.done():
                del self._tasks[key]
                return True
        return False

    async def run(self, key: str, factory: Callable[[], Awaitable[Any]]) -> Any:
        task = self._tasks.get(key)
        if task is not None:
            self.hits += 1
            return await asyncio.shield(task)
        self.misses += 1
        if not self._make_room():
            # Cache full of in-flight work: run uncached instead of blocking.
            return await factory()
        task = asyncio.ensure_future(factory())
        self._tasks[key] = task
        return await asyncio.shield(task)
