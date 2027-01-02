import pytest
from fastapi.testclient import TestClient

from backend.api.v1.endpoints import health
from backend.main import create_app


@pytest.fixture
def configured_oauth_client(monkeypatch):
    monkeypatch.setenv("OAUTH_ISSUER", "https://issuer.example.com")
    monkeypatch.setenv("OAUTH_AUDIENCE", "ai-service")
    monkeypatch.setenv("OAUTH_JWKS_URL", "https://issuer.example.com/.well-known/jwks.json")
    monkeypatch.setenv("OAUTH_REQUIRED_SCOPE", "ai:access")
    monkeypatch.setattr(health, "_ffmpeg_available", lambda: True)
    monkeypatch.setattr(health, "_gemini_key_present", lambda: True)
    return TestClient(create_app())


@pytest.mark.parametrize("path", ["/", "/health/live", "/health/ready"])
def test_health_probes_bypass_oauth(configured_oauth_client, path: str):
    response = configured_oauth_client.get(path)
    assert response.status_code not in (401, 403, 503)


def test_generate_still_requires_oauth_token(configured_oauth_client):
    response = configured_oauth_client.post("/generate", json={})
    assert response.status_code == 401
    assert response.json()["detail"] == "Missing Bearer token"
