"""UUIDv7 generation (RFC 9562).

Python 3.12's ``uuid`` module has no ``uuid7``. Time-ordered ids keep B-tree
indexes compact and make ids roughly sortable by creation time.
"""

from __future__ import annotations

import os
import threading
import time
import uuid

_lock = threading.Lock()
_last_ms = 0
_counter = 0


def uuid7() -> uuid.UUID:
    """Return a UUIDv7 that is monotonic within this process.

    Layout: 48-bit Unix ms timestamp | version 7 | 12-bit counter (rand_a) |
    variant | 62 random bits (rand_b).
    """
    global _last_ms, _counter
    with _lock:
        now_ms = time.time_ns() // 1_000_000
        if now_ms > _last_ms:
            _last_ms = now_ms
            _counter = int.from_bytes(os.urandom(2), "big") & 0x07FF  # leave headroom
        else:
            _counter += 1
            if _counter > 0x0FFF:  # counter overflow: advance the logical clock
                _last_ms += 1
                _counter = 0
        timestamp_ms = _last_ms
        counter = _counter

    rand_b = int.from_bytes(os.urandom(8), "big") & ((1 << 62) - 1)
    value = (timestamp_ms & ((1 << 48) - 1)) << 80
    value |= 0x7 << 76
    value |= counter << 64
    value |= 0b10 << 62
    value |= rand_b
    return uuid.UUID(int=value)
