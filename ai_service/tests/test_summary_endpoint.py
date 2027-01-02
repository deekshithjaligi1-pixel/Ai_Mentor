import pytest
from fastapi import FastAPI
from fastapi.testclient import TestClient

from backend.api.v1.router import api_v1_router
from backend.services.providers import manager as provider_manager


@pytest.fixture
def client():
    app = FastAPI()
    app.include_router(api_v1_router)

    with TestClient(app) as test_client:
        yield test_client


@pytest.mark.parametrize(
    "reading_level",
    ["beginner", "intermediate", "advanced"],
)
def test_generate_summary_accepts_reading_levels(client, monkeypatch, reading_level):
    expected_response = {
        "introduction": "A Python introduction.",
        "key_concepts": ["Python", "Programming"],
    }

    def mock_generate_summary(data):
        assert data.reading_level == reading_level
        return expected_response

    monkeypatch.setattr(
        provider_manager,
        "generate_summary",
        mock_generate_summary,
    )

    response = client.post(
        "/generate-summary",
        json={"topic": "Python", "reading_level": reading_level},
    )

    assert response.status_code == 200
    assert response.json() == expected_response


def test_generate_summary_without_reading_level(client, monkeypatch):
    expected_response = {
        "introduction": "A Python introduction.",
        "key_concepts": ["Python", "Programming"],
    }

    def mock_generate_summary(data):
        assert data.reading_level is None
        return expected_response

    monkeypatch.setattr(
        provider_manager,
        "generate_summary",
        mock_generate_summary,
    )

    response = client.post(
        "/generate-summary",
        json={"topic": "Python"},
    )

    assert response.status_code == 200
    assert response.json() == expected_response


@pytest.mark.parametrize("reading_level", ["expert", ""])
def test_generate_summary_rejects_unsupported_reading_levels(client, reading_level):
    response = client.post(
        "/generate-summary",
        json={"topic": "Python", "reading_level": reading_level},
    )

    assert response.status_code == 422
