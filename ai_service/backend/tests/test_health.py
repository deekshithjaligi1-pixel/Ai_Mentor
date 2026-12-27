import pytest
from fastapi import FastAPI
from fastapi.testclient import TestClient

from backend.api.v1.endpoints import health


@pytest.fixture
def client():
    app = FastAPI()
    app.include_router(health.router)
    return TestClient(app)


@pytest.fixture
def healthy(monkeypatch, tmp_path):
    """Everything the service needs is present."""
    video = tmp_path / "modi.mp4"
    video.write_bytes(b"video")
    outputs = tmp_path / "outputs"
    outputs.mkdir()

    monkeypatch.setattr(health, "DEFAULT_INPUT_VIDEO", video)
    monkeypatch.setattr(health, "OUTPUT_DIR", outputs)
    monkeypatch.setattr(health, "_ffmpeg_available", lambda: True)
    monkeypatch.setattr(health.config, "GEMINI_API_KEY", "test-secret-key", raising=False)
    monkeypatch.setattr(health.config, "GROQ_ENABLED", False, raising=False)
    monkeypatch.setattr(health.config, "CLOUDINARY_ENABLED", False, raising=False)
    monkeypatch.setattr(health.config, "DID_API_KEY", None, raising=False)
    return tmp_path


def test_liveness_is_always_ok(client, monkeypatch, tmp_path):
    monkeypatch.setattr(health, "DEFAULT_INPUT_VIDEO", tmp_path / "missing.mp4")
    monkeypatch.setattr(health, "OUTPUT_DIR", tmp_path / "missing")
    monkeypatch.setattr(health, "_ffmpeg_available", lambda: False)
    monkeypatch.setattr(health.config, "GEMINI_API_KEY", None, raising=False)

    response = client.get("/health/live")

    assert response.status_code == 200
    assert response.json() == {"status": "ok"}


def test_ready_when_everything_is_available(client, healthy):
    response = client.get("/health/ready")

    assert response.status_code == 200
    body = response.json()
    assert body["status"] == "ready"
    assert all(body["checks"].values())
    assert "reasons" not in body


@pytest.mark.parametrize(
    ("break_it", "failed_check", "message"),
    [
        (
            lambda m, h, p: m.setattr(h, "_ffmpeg_available", lambda: False),
            "ffmpeg",
            "FFmpeg is not available",
        ),
        (
            lambda m, h, p: m.setattr(h.config, "GEMINI_API_KEY", None, raising=False),
            "gemini_api_key",
            "GEMINI_API_KEY is not configured",
        ),
        (
            lambda m, h, p: m.setattr(h.config, "GEMINI_API_KEY", "   ", raising=False),
            "gemini_api_key",
            "GEMINI_API_KEY is not configured",
        ),
        (
            lambda m, h, p: m.setattr(h, "DEFAULT_INPUT_VIDEO", p / "gone.mp4"),
            "default_input_video",
            "Default input video input/modi.mp4 is missing",
        ),
        (
            lambda m, h, p: m.setattr(h, "OUTPUT_DIR", p / "no-such-folder"),
            "outputs_writable",
            "outputs folder is missing or not writable",
        ),
        (
            lambda m, h, p: m.setattr(h, "_can_write", lambda path: False),
            "outputs_writable",
            "outputs folder is missing or not writable",
        ),
    ],
)
def test_not_ready_when_a_requirement_is_missing(
    client, healthy, monkeypatch, break_it, failed_check, message
):
    break_it(monkeypatch, health, healthy)

    response = client.get("/health/ready")

    assert response.status_code == 503
    body = response.json()
    assert body["status"] == "not_ready"
    assert body["reasons"] == [message]
    assert body["checks"][failed_check] is False
    assert [name for name, ok in body["checks"].items() if not ok] == [failed_check]


def test_every_failure_is_listed(client, monkeypatch, tmp_path):
    monkeypatch.setattr(health, "DEFAULT_INPUT_VIDEO", tmp_path / "missing.mp4")
    monkeypatch.setattr(health, "OUTPUT_DIR", tmp_path / "missing")
    monkeypatch.setattr(health, "_ffmpeg_available", lambda: False)
    monkeypatch.setattr(health.config, "GEMINI_API_KEY", "", raising=False)

    response = client.get("/health/ready")

    assert response.status_code == 503
    assert response.json()["reasons"] == list(health.CHECK_FAILURES.values())


def test_optional_integrations_are_reported_but_never_block_readiness(client, healthy, monkeypatch):
    response = client.get("/health/ready")
    assert response.status_code == 200
    assert response.json()["integrations"] == {
        "groq": "disabled",
        "cloudinary": "disabled",
        "did": "disabled",
    }

    monkeypatch.setattr(health.config, "GROQ_ENABLED", True, raising=False)
    monkeypatch.setattr(health.config, "CLOUDINARY_ENABLED", True, raising=False)
    monkeypatch.setattr(health.config, "DID_API_KEY", "did-key", raising=False)

    response = client.get("/health/ready")
    assert response.status_code == 200
    assert response.json()["integrations"] == {
        "groq": "enabled",
        "cloudinary": "enabled",
        "did": "enabled",
    }


def test_responses_never_expose_secrets_or_paths(client, healthy, monkeypatch):
    monkeypatch.setattr(health.config, "DID_API_KEY", "did-secret", raising=False)

    ready = client.get("/health/ready")
    monkeypatch.setattr(health, "_ffmpeg_available", lambda: False)
    not_ready = client.get("/health/ready")

    for response in (ready, not_ready):
        text = response.text
        assert "test-secret-key" not in text
        assert "did-secret" not in text
        assert str(healthy) not in text


def test_probes_need_no_credentials(client, healthy):
    assert client.get("/health/live").status_code == 200
    assert client.get("/health/ready").status_code == 200
