"""In-memory store of validated image bytes, keyed by a random image_id.

Only bytes that already passed ``image_guard`` validation are stored. The store is
bounded: when ``max_items`` is exceeded the oldest entries are evicted.
"""

from __future__ import annotations

import secrets
import threading
from collections import OrderedDict
from dataclasses import dataclass

DEFAULT_MAX_ITEMS = 500


@dataclass(frozen=True)
class StoredImage:
    content: bytes
    content_type: str


class ImageStore:
    def __init__(self, max_items: int = DEFAULT_MAX_ITEMS) -> None:
        self._max_items = max(1, max_items)
        self._items: OrderedDict[str, StoredImage] = OrderedDict()
        self._lock = threading.Lock()

    def put(self, content: bytes, content_type: str, image_id: str | None = None) -> str:
        """Store bytes and return the image_id (random unless one is supplied)."""
        key = image_id or secrets.token_urlsafe(16)
        with self._lock:
            self._items[key] = StoredImage(content=content, content_type=content_type)
            self._items.move_to_end(key)
            while len(self._items) > self._max_items:
                self._items.popitem(last=False)
        return key

    def get(self, image_id: str) -> StoredImage | None:
        with self._lock:
            return self._items.get(image_id)

    def __len__(self) -> int:
        with self._lock:
            return len(self._items)


_store = ImageStore()


def get_image_store() -> ImageStore:
    """Return the process-wide ImageStore."""
    return _store
