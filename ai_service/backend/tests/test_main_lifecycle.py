import asyncio
import sys
from pathlib import Path
from unittest.mock import AsyncMock, patch

import pytest

AI_SERVICE_PATH = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(AI_SERVICE_PATH))

from backend import main


@pytest.fixture(autouse=True)
def restore_shutdown_state():
    original_state = main.job_tracker.shutting_down

    with patch.object(main, "initialize_rate_limiter", new_callable=AsyncMock) as mock_initialize:
        with patch.object(main, "close_rate_limiter", new_callable=AsyncMock) as mock_close:
            try:
                yield
                mock_initialize.assert_awaited_once()
                mock_close.assert_awaited_once()
            finally:
                main.job_tracker.shutting_down = original_state


def test_rag_disabled_starts_without_database():
    async def run_lifespan():
        with patch.object(main, "RAG_ENABLED", False):
            with patch.object(main, "validate_rag_service_key"):
                with patch.object(main, "check_ffmpeg"):
                    with patch.object(
                        main, "wait_for_jobs_to_finish", new_callable=AsyncMock
                    ) as mock_wait:
                        with patch.object(main.db, "open_database_pool") as mock_open:
                            with patch.object(main.db, "close_database_pool") as mock_close:
                                async with main.lifespan(main.app):
                                    pass

        mock_open.assert_not_called()
        mock_close.assert_not_called()
        mock_wait.assert_awaited_once()

    asyncio.run(run_lifespan())


def test_rag_enabled_opens_and_closes_database_in_order():
    async def run_lifespan():
        events = []

        async def mock_wait(**kwargs):
            events.append("wait")

        with patch.object(main, "RAG_ENABLED", True):
            with patch.object(main, "validate_rag_service_key"):
                with patch.object(main, "check_ffmpeg"):
                    with patch.object(
                        main, "wait_for_jobs_to_finish", side_effect=mock_wait
                    ) as mock_wait:
                        with patch.object(
                            main.db,
                            "open_database_pool",
                            side_effect=lambda: events.append("open"),
                        ) as mock_open:
                            with patch.object(
                                main.db,
                                "close_database_pool",
                                side_effect=lambda: events.append("close"),
                            ) as mock_close:
                                async with main.lifespan(main.app):
                                    events.append("running")

        assert events == ["open", "running", "wait", "close"]
        mock_open.assert_called_once()
        mock_close.assert_called_once()
        assert (
            mock_wait.await_args.kwargs["timeout_seconds"] == main.JOB_SHUTDOWN_GRACE_PERIOD_SECONDS
        )

    asyncio.run(run_lifespan())


def test_database_closes_even_if_shutdown_wait_fails():
    async def run_lifespan():
        events = []
        shutdown_error = RuntimeError("Simulated shutdown failure")

        async def failing_wait(**kwargs):
            events.append("wait")
            raise shutdown_error

        with patch.object(main, "RAG_ENABLED", True):
            with patch.object(main, "validate_rag_service_key"):
                with patch.object(main, "check_ffmpeg"):
                    with patch.object(
                        main,
                        "wait_for_jobs_to_finish",
                        side_effect=failing_wait,
                    ) as mock_wait:
                        with patch.object(
                            main.db,
                            "open_database_pool",
                            side_effect=lambda: events.append("open"),
                        ) as mock_open:
                            with patch.object(
                                main.db,
                                "close_database_pool",
                                side_effect=lambda: events.append("close"),
                            ) as mock_close:
                                with pytest.raises(RuntimeError) as exc_info:
                                    async with main.lifespan(main.app):
                                        events.append("running")

        assert exc_info.value is shutdown_error
        assert events == ["open", "running", "wait", "close"]
        mock_open.assert_called_once()
        mock_close.assert_called_once()
        mock_wait.assert_awaited_once()

    asyncio.run(run_lifespan())


def test_rag_enabled_database_startup_failure_prevents_application_start():
    async def run_lifespan():
        with patch.object(main, "RAG_ENABLED", True):
            with patch.object(main, "validate_rag_service_key"):
                with patch.object(main, "check_ffmpeg"):
                    with patch.object(
                        main.db,
                        "open_database_pool",
                        side_effect=RuntimeError("Database startup failed"),
                    ) as mock_open:
                        with patch.object(main.db, "close_database_pool") as mock_close:
                            with pytest.raises(RuntimeError, match="Database startup failed"):
                                async with main.lifespan(main.app):
                                    pytest.fail("Application started despite database failure.")

        mock_open.assert_called_once()
        mock_close.assert_not_called()

    asyncio.run(run_lifespan())


def test_rag_disabled_does_not_close_database_when_shutdown_wait_fails():
    async def run_lifespan():
        shutdown_error = RuntimeError("Simulated shutdown failure")

        with patch.object(main, "RAG_ENABLED", False):
            with patch.object(main, "validate_rag_service_key"):
                with patch.object(main, "check_ffmpeg"):
                    with patch.object(
                        main,
                        "wait_for_jobs_to_finish",
                        new_callable=AsyncMock,
                        side_effect=shutdown_error,
                    ) as mock_wait:
                        with patch.object(main.db, "open_database_pool") as mock_open:
                            with patch.object(main.db, "close_database_pool") as mock_close:
                                with pytest.raises(RuntimeError) as exc_info:
                                    async with main.lifespan(main.app):
                                        pass

        assert exc_info.value is shutdown_error
        mock_wait.assert_awaited_once()
        mock_open.assert_not_called()
        mock_close.assert_not_called()

    asyncio.run(run_lifespan())


def test_shutdown_state_changes_during_lifespan():
    async def run_lifespan():
        with patch.object(main, "RAG_ENABLED", False):
            with patch.object(main, "validate_rag_service_key"):
                with patch.object(main, "check_ffmpeg"):
                    with patch.object(
                        main,
                        "wait_for_jobs_to_finish",
                        new_callable=AsyncMock,
                    ):
                        async with main.lifespan(main.app):
                            assert main.job_tracker.shutting_down is False

        assert main.job_tracker.shutting_down is True

    asyncio.run(run_lifespan())
