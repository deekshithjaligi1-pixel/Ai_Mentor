import asyncio
import threading
import time

import pytest

from backend.services import concurrency


@pytest.mark.asyncio
async def test_run_bounded_limits_concurrent_calls(monkeypatch):
    concurrency._semaphore_by_loop.clear()
    monkeypatch.setattr(concurrency, "MAX_CONCURRENT_AI_CALLS", 2)

    lock = threading.Lock()
    active = 0
    max_active = 0

    def slow_call(value: int) -> int:
        nonlocal active, max_active
        with lock:
            active += 1
            if active > max_active:
                max_active = active
        time.sleep(0.05)
        with lock:
            active -= 1
        return value * 2

    results = await asyncio.gather(*(concurrency.run_bounded(slow_call, i) for i in range(6)))

    assert results == [0, 2, 4, 6, 8, 10]
    assert max_active <= 2
