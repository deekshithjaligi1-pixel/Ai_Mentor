import asyncio
from collections.abc import Callable
from typing import Any, TypeVar

from backend.config import MAX_CONCURRENT_AI_CALLS

T = TypeVar("T")

_semaphore_by_loop: dict[int, asyncio.Semaphore] = {}


def get_ai_call_semaphore() -> asyncio.Semaphore:
    """Return the shared interactive AI call semaphore for the current event loop."""
    loop = asyncio.get_running_loop()
    loop_id = id(loop)
    semaphore = _semaphore_by_loop.get(loop_id)
    if semaphore is None:
        semaphore = asyncio.Semaphore(MAX_CONCURRENT_AI_CALLS)
        _semaphore_by_loop[loop_id] = semaphore
    return semaphore


async def run_bounded(function: Callable[..., T], *args: Any, **kwargs: Any) -> T:
    """Run a blocking provider call inside the shared semaphore and worker thread."""
    async with get_ai_call_semaphore():
        return await asyncio.to_thread(function, *args, **kwargs)
