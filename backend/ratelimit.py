"""A small sliding-window rate limiter.

Kept in process memory: correct for one server process (the free hosting
plan), but each extra worker would keep its own counts. A shared store such as
Redis would be the next step if the API ever runs on several machines.
"""

from __future__ import annotations

import threading
import time
from collections import defaultdict, deque
from collections.abc import Callable


class RateLimiter:
    """Allow at most `limit` events per `window_seconds` for each key."""

    def __init__(
        self, limit: int, window_seconds: float, clock: Callable[[], float] = time.monotonic
    ):
        self.limit = limit
        self.window = window_seconds
        self._clock = clock
        self._events: dict[str, deque[float]] = defaultdict(deque)
        self._lock = threading.Lock()  # routes run in a thread pool

    def hit(self, key: str) -> float:
        """Record one event. Returns 0 if allowed, else seconds until the next free slot."""
        now = self._clock()
        with self._lock:
            events = self._events[key]
            while events and events[0] <= now - self.window:
                events.popleft()
            if len(events) >= self.limit:
                return max(0.0, events[0] + self.window - now)
            events.append(now)
            return 0.0

    def reset(self) -> None:
        with self._lock:
            self._events.clear()
