import json
from types import SimpleNamespace
from unittest.mock import AsyncMock, patch

from backend.schemas.assistant import AssistantRequest
from backend.schemas.lessons import SyllabusRequest
from backend.services import model_streams
from fastapi import FastAPI
from fastapi.testclient import TestClient


def events(frames):
    result = []
    for frame in frames:
        name, data = frame.strip().split("\n", 1)
        result.append((name.removeprefix("event: "), json.loads(data.removeprefix("data: "))))
    return result


def chunks(*texts):
    return iter(SimpleNamespace(text=text, candidates=[]) for text in texts)


def test_chat_streams_and_removes_route_line():
    request = AssistantRequest(message="Explain loops", context="Learning loops")
    with (
        patch.object(model_streams, "GEMINI_API_KEY", "test"),
        patch.object(
            model_streams,
            "gemini_stream",
            return_value=chunks("A loop ", "repeats.\nRO", "UTE:/settings"),
        ),
    ):
        result = events(model_streams.assistant_events(request))
    assert (
        "".join(data["text"] for name, data in result if name == "delta").strip()
        == "A loop repeats."
    )
    assert result[-1] == (
        "done",
        {"reply": "A loop repeats.", "route": "/settings", "refused": False},
    )


def test_scope_marker_is_never_streamed():
    request = AssistantRequest(message="Question", context="Course context")
    with (
        patch.object(model_streams, "GEMINI_API_KEY", "test"),
        patch.object(model_streams, "gemini_stream", return_value=chunks("SCO", "PE:OUT")),
    ):
        result = events(model_streams.assistant_events(request))
    assert len(result) == 1
    assert result[0][0] == "done" and result[0][1]["refused"]


def test_syllabus_fallback_resets_partial_preview():
    request = SyllabusRequest(course_title="Biology")

    def broken():
        yield SimpleNamespace(text='{"modules":')
        raise RuntimeError("connection lost")

    with (
        patch.object(model_streams, "gemini_stream", return_value=broken()),
        patch.object(
            model_streams.manager.groq_provider, "generate_syllabus", return_value={"modules": []}
        ),
    ):
        result = events(model_streams.syllabus_events(request))
    assert [name for name, _ in result] == ["delta", "reset", "done"]
    assert result[-1][1]["data"] == {"modules": []}


def test_syllabus_validates_before_completion():
    request = SyllabusRequest(course_title="Biology")
    with (
        patch.object(model_streams, "gemini_stream", return_value=chunks('{"wrong":1}')),
        patch.object(
            model_streams.manager.groq_provider, "generate_syllabus", side_effect=RuntimeError()
        ),
    ):
        result = events(model_streams.syllabus_events(request))
    assert [name for name, _ in result] == ["delta", "reset", "error"]


def test_syllabus_endpoint_negotiates_json_and_sse():
    from backend.api.v1.endpoints import syllabus

    app = FastAPI()
    app.include_router(syllabus.router)
    with (
        TestClient(app) as client,
        patch.object(syllabus.provider_manager, "generate_syllabus", return_value={"modules": []}),
        patch.object(syllabus, "enforce_rate_limit", new=AsyncMock(return_value=None)),
        patch.object(syllabus, "syllabus_events", return_value=iter(["event: done\ndata: {}\n\n"])),
    ):
        payload = {"course_title": "Biology"}
        response = client.post("/generate-syllabus", json=payload)
        assert response.json() == {"modules": []}
        response = client.post(
            "/generate-syllabus", json=payload, headers={"Accept": "text/event-stream"}
        )
        assert response.headers["content-type"].startswith("text/event-stream")
        assert "event: done" in response.text
