"""Lightweight in-memory TTL cache to prevent redundant full-table database scans."""

from __future__ import annotations

import threading
import time
from typing import Any, Callable, Dict, Optional, Tuple


class TTLCache:
    """Thread-safe key-value cache with per-entry expiration."""

    def __init__(self, default_ttl: int = 300):
        self._default_ttl = default_ttl
        self._store: Dict[str, Tuple[float, Any]] = {}
        self._lock = threading.Lock()

    def get(self, key: str) -> Optional[Any]:
        now = time.monotonic()
        with self._lock:
            item = self._store.get(key)
            if not item:
                return None
            expires_at, value = item
            if now >= expires_at:
                del self._store[key]
                return None
            return value

    def set(self, key: str, value: Any, ttl: Optional[int] = None) -> Any:
        expires_at = time.monotonic() + (ttl if ttl is not None else self._default_ttl)
        with self._lock:
            self._store[key] = (expires_at, value)
        return value

    def get_or_compute(
        self, key: str, loader: Callable[[], Any], ttl: Optional[int] = None
    ) -> Any:
        cached = self.get(key)
        if cached is not None:
            return cached
        value = loader()
        return self.set(key, value, ttl=ttl)

    def invalidate(self, prefix: Optional[str] = None) -> None:
        with self._lock:
            if prefix is None:
                self._store.clear()
            else:
                for k in list(self._store.keys()):
                    if k.startswith(prefix):
                        del self._store[k]


shared_cache = TTLCache()
