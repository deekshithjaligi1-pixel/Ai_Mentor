import os
import subprocess
import sys
from pathlib import Path

import pytest
from fastapi import FastAPI
from fastapi.testclient import TestClient

AI_SERVICE_DIR = Path(__file__).resolve().parents[1]
if str(AI_SERVICE_DIR) not in sys.path:
    sys.path.insert(0, str(AI_SERVICE_DIR))

from backend import config
from backend.api.v1.endpoints.jobs import router as jobs_router
from backend.services import job_tracker


@pytest.fixture
def client():
    app = FastAPI()
    app.include_router(jobs_router)
    with TestClient(app) as test_client:
        yield test_client


@pytest.fixture(autouse=True)
def clean_job_state():
    job_tracker.job_status.clear()
    job_tracker.generation_cache.clear()
    job_tracker.active_jobs.clear()
    job_tracker.shutdown_failed_jobs.clear()
    yield
    job_tracker.job_status.clear()
    job_tracker.generation_cache.clear()
    job_tracker.active_jobs.clear()
    job_tracker.shutdown_failed_jobs.clear()


def populate_job_states():
    job_tracker.queue_job("queued-job")

    job_tracker.queue_job("processing-job")
    job_tracker.init_job_processing("processing-job")

    job_tracker.queue_job("ready-job")
    job_tracker.init_job_processing("ready-job")
    job_tracker.mark_job_ready(
        "ready-job",
        cloudinary_url="https://example.com/video.mp4",
        local_video_url="/video-stream/video.mp4",
        subtitle_vtt_url="https://example.com/sub.vtt",
        subtitle_srt_url=None,
        meta_info={"provider": "gemini"},
    )

    job_tracker.queue_job("failed-job")
    job_tracker.mark_job_failed("failed-job", error="Render failed")

    return {
        "queued": "queued-job",
        "processing": "processing-job",
        "ready": "ready-job",
        "failed": "failed-job",
        "not_found": "missing-job",
    }


def run_config_import(value=None):
    env = os.environ.copy()
    if value is None:
        env.pop("JOB_STATUS_RETRY_AFTER_SECONDS", None)
    else:
        env["JOB_STATUS_RETRY_AFTER_SECONDS"] = value

    return subprocess.run(
        [
            sys.executable,
            "-c",
            (
                "from backend.config import JOB_STATUS_RETRY_AFTER_SECONDS; "
                "print(JOB_STATUS_RETRY_AFTER_SECONDS)"
            ),
        ],
        cwd=AI_SERVICE_DIR,
        env=env,
        capture_output=True,
        text=True,
    )


@pytest.mark.parametrize("state", ["queued", "processing", "ready", "failed", "not_found"])
def test_status_retry_after_default(client, state):
    job_ids = populate_job_states()
    job_id = job_ids[state]
    expected_body = job_tracker.get_job_status(job_id)

    response = client.get(f"/status/{job_id}")

    assert response.status_code == 200
    assert response.json() == expected_body
    if state in {"queued", "processing"}:
        assert response.headers.get("retry-after") == "5"
    else:
        assert "retry-after" not in response.headers


@pytest.mark.parametrize("state", ["queued", "processing", "ready", "failed", "not_found"])
def test_status_retry_after_override_preserves_body(client, monkeypatch, state):
    job_ids = populate_job_states()
    job_id = job_ids[state]
    expected_body = job_tracker.get_job_status(job_id)
    monkeypatch.setattr(config, "JOB_STATUS_RETRY_AFTER_SECONDS", 12)

    response = client.get(f"/status/{job_id}")

    assert response.status_code == 200
    assert response.json() == expected_body
    if state in {"queued", "processing"}:
        assert response.headers.get("retry-after") == "12"
    else:
        assert "retry-after" not in response.headers


def test_retry_after_config_defaults_and_override():
    default_result = run_config_import()
    assert default_result.returncode == 0
    assert default_result.stdout.strip() == "5"

    override_result = run_config_import("15")
    assert override_result.returncode == 0
    assert override_result.stdout.strip() == "15"


@pytest.mark.parametrize("invalid_value", ["0", "-3", "abc", "2.5"])
def test_retry_after_config_rejects_invalid_values(invalid_value):
    result = run_config_import(invalid_value)
    assert result.returncode != 0
    assert "JOB_STATUS_RETRY_AFTER_SECONDS" in result.stderr
