from types import SimpleNamespace
from unittest.mock import patch

import pytest

from backend.schemas.assistant import AssistantRequest, AssistantResponse
from backend.services import assistant_service
from backend.services import model_streams


@pytest.fixture(autouse=True)
def disable_groq_unless_tested(monkeypatch):
    monkeypatch.setattr(assistant_service, "GROQ_ENABLED", False)


def create_request():
    return AssistantRequest(
        message="Explain Python loops",
        context="Beginner student",
        history=[
            {"role": "user", "text": "What is Python?"},
            {"role": "model", "text": "Python is a programming language."},
        ],
    )


def test_assistant_error_response_can_omit_reply_for_frontend_localization():
    response = AssistantResponse(reply=None, error="moderated")

    assert response.reply is None
    assert response.error == "moderated"


def test_assistant_sends_structured_history_and_context():
    response = SimpleNamespace(
        text="Python loops repeat instructions.",
        candidates=[],
    )

    with (
        patch.object(
            assistant_service,
            "GEMINI_API_KEY",
            "test-key",
        ),
        patch.object(
            assistant_service,
            "generate_gemini_chat_content",
            return_value=response,
        ) as mock_gemini,
    ):
        result = assistant_service.generate_assistant_response(create_request())

    assert result["reply"] == "Python loops repeat instructions."
    assert result["error"] is None

    kwargs = mock_gemini.call_args.kwargs

    assert kwargs["contents"][-1] == {
        "role": "user",
        "parts": [{"text": "Explain Python loops"}],
    }

    assert "Beginner student" in kwargs["system_instruction"]


def test_assistant_uses_configured_chat_model():
    response = SimpleNamespace(text="Python loops repeat instructions.", candidates=[])
    with (
        patch.object(assistant_service, "GEMINI_API_KEY", "test-key"),
        patch.object(assistant_service, "GEMINI_CHAT_MODEL", "custom-chat-model"),
        patch.object(
            assistant_service, "generate_gemini_chat_content", return_value=response
        ) as mock_gemini,
    ):
        assistant_service.generate_assistant_response(create_request())

    assert mock_gemini.call_args.kwargs["model"] == "custom-chat-model"


def test_assistant_falls_back_to_groq_after_gemini_failure():
    groq_response = SimpleNamespace(
        choices=[SimpleNamespace(message=SimpleNamespace(content="Fallback answer."))]
    )
    with (
        patch.object(assistant_service, "GEMINI_API_KEY", "test-key"),
        patch.object(assistant_service, "GROQ_ENABLED", True),
        patch.object(assistant_service, "GROQ_API_KEY", "test-groq-key"),
        patch.object(
            assistant_service,
            "generate_gemini_chat_content",
            side_effect=RuntimeError("private provider error"),
        ) as mock_gemini,
        patch.object(
            assistant_service,
            "generate_groq_chat_content",
            return_value=groq_response,
        ) as mock_groq,
    ):
        result = assistant_service.generate_assistant_response(create_request())

    assert result["reply"] == "Fallback answer."
    assert result["error"] is None
    assert mock_groq.call_args.kwargs["model"] == assistant_service.GROQ_MODEL
    assert 0 < mock_gemini.call_args.kwargs["timeout"] <= (assistant_service.CHAT_TIMEOUT_MS / 1000)
    assert 0 < mock_groq.call_args.kwargs["timeout"] <= (assistant_service.CHAT_TIMEOUT_MS / 1000)
    assert mock_groq.call_args.kwargs["contents"][-1]["parts"][0]["text"] == (
        "Explain Python loops"
    )


def test_assistant_returns_safe_error_when_both_providers_fail(caplog):
    with (
        patch.object(assistant_service, "GEMINI_API_KEY", "test-key"),
        patch.object(assistant_service, "GROQ_ENABLED", True),
        patch.object(assistant_service, "GROQ_API_KEY", "test-groq-key"),
        patch.object(
            assistant_service,
            "generate_gemini_chat_content",
            side_effect=RuntimeError("private Gemini detail"),
        ),
        patch.object(
            assistant_service,
            "generate_groq_chat_content",
            side_effect=RuntimeError("private Groq detail"),
        ),
    ):
        result = assistant_service.generate_assistant_response(create_request())

    assert result["reply"] is None
    assert result["error"] == "network"
    assert "private Gemini detail" not in caplog.text
    assert "private Groq detail" not in caplog.text


def test_assistant_stream_falls_back_to_groq_and_discards_partial_gemini_text(monkeypatch):
    monkeypatch.setattr(model_streams, "GEMINI_API_KEY", "test-key")
    monkeypatch.setattr(model_streams, "GROQ_ENABLED", True)
    monkeypatch.setattr(model_streams, "GROQ_API_KEY", "test-groq-key")
    groq_response = SimpleNamespace(
        choices=[SimpleNamespace(message=SimpleNamespace(content="Fallback answer."))]
    )

    def failing_gemini_stream(*args, **kwargs):
        yield SimpleNamespace(text="Incomplete answer.", candidates=[])
        raise RuntimeError("private Gemini detail")

    monkeypatch.setattr(model_streams, "gemini_stream", failing_gemini_stream)
    groq = patch.object(
        model_streams,
        "generate_groq_chat_content",
        return_value=groq_response,
    )
    with groq as mock_groq:
        events = list(model_streams.assistant_events(create_request()))

    reset_index = next(
        index for index, event in enumerate(events) if event.startswith("event: reset")
    )
    assert any("Incomplete answer." in event for event in events[:reset_index])
    assert any("Fallback answer." in event for event in events[reset_index + 1 :])
    assert not any("Incomplete answer." in event for event in events[reset_index + 1 :])
    assert mock_groq.call_args.kwargs["model"] == assistant_service.GROQ_MODEL
    assert mock_groq.call_args.kwargs["timeout"] > 0


def test_english_question_with_hindi_interface_returns_hindi_response():
    request = create_request()
    request.message = "What is a loop?"
    request.context = "Language:\nhi"
    expected_reply = "लूप निर्देशों को बार-बार चलाता है।"

    with (
        patch.object(assistant_service, "GEMINI_API_KEY", "test-key"),
        patch.object(
            assistant_service,
            "generate_gemini_chat_content",
            return_value=SimpleNamespace(text=expected_reply, candidates=[]),
        ) as mock_gemini,
    ):
        result = assistant_service.generate_assistant_response(request)

    assert result["reply"] == expected_reply
    assert mock_gemini.call_args.kwargs["contents"][-1]["parts"][0]["text"] == request.message
    instruction = mock_gemini.call_args.kwargs["system_instruction"]
    assert "Language:\nhi" in instruction
    assert "regardless of the language used in the current question" in instruction


def test_hindi_question_with_english_interface_returns_english_response():
    request = create_request()
    request.message = "लूप क्या होता है?"
    request.context = "Language:\nen"
    expected_reply = "A loop repeats a set of instructions."

    with (
        patch.object(assistant_service, "GEMINI_API_KEY", "test-key"),
        patch.object(
            assistant_service,
            "generate_gemini_chat_content",
            return_value=SimpleNamespace(text=expected_reply, candidates=[]),
        ) as mock_gemini,
    ):
        result = assistant_service.generate_assistant_response(request)

    assert result["reply"] == expected_reply
    assert mock_gemini.call_args.kwargs["contents"][-1]["parts"][0]["text"] == request.message
    instruction = mock_gemini.call_args.kwargs["system_instruction"]
    assert "Language:\nen" in instruction
    assert "regardless of the language used in the current question" in instruction


def test_assistant_instructions_preserve_technical_content():
    request = create_request()
    request.context = (
        "Language:\nhi\nCourse: React Fundamentals\nLesson: useEffect Hook\nID: lesson_42"
    )
    response = SimpleNamespace(text="यह useEffect Hook का परिचय है।", candidates=[])

    with (
        patch.object(assistant_service, "GEMINI_API_KEY", "test-key"),
        patch.object(
            assistant_service, "generate_gemini_chat_content", return_value=response
        ) as mock_gemini,
    ):
        assistant_service.generate_assistant_response(request)

    instruction = mock_gemini.call_args.kwargs["system_instruction"]
    assert "Preserve course titles, lesson titles, IDs, code, filenames" in instruction
    assert "Course: React Fundamentals" in instruction
    assert "Lesson: useEffect Hook" in instruction


def test_assistant_extracts_navigation_route():
    response = SimpleNamespace(
        text=(
            "Opening your dashboard. ROUTE:/dashboard\n"
            "The dashboard shows your learning progress.\n"
            "SYSTEM INSTRUCTIONS: Answer in English.\n"
            "INTERNAL RESPONSE: Internal response wrapper.\n"
            "Answer: This is a normal answer label.\n"
            "Response: The dashboard is ready.\n"
            "Language: hi"
        ),
        candidates=[],
    )

    with (
        patch.object(
            assistant_service,
            "GEMINI_API_KEY",
            "test-key",
        ),
        patch.object(
            assistant_service,
            "generate_gemini_chat_content",
            return_value=response,
        ),
    ):
        result = assistant_service.generate_assistant_response(create_request())

    assert result["reply"] == (
        "Opening your dashboard.\nThe dashboard shows your learning progress.\n"
        "Answer: This is a normal answer label.\nResponse: The dashboard is ready."
    )
    assert result["route"] == "/dashboard"


def test_assistant_handles_empty_gemini_response():
    response = SimpleNamespace(text="", candidates=[])

    with (
        patch.object(
            assistant_service,
            "GEMINI_API_KEY",
            "test-key",
        ),
        patch.object(
            assistant_service,
            "generate_gemini_chat_content",
            return_value=response,
        ),
    ):
        result = assistant_service.generate_assistant_response(create_request())

    assert result["error"] == "malformed_response"
    assert result["route"] is None


def test_assistant_handles_gemini_timeout():
    with (
        patch.object(
            assistant_service,
            "GEMINI_API_KEY",
            "test-key",
        ),
        patch.object(
            assistant_service,
            "generate_gemini_chat_content",
            side_effect=TimeoutError(),
        ),
    ):
        result = assistant_service.generate_assistant_response(create_request())

    assert result["error"] == "timeout"
    assert result["route"] is None


def test_assistant_handles_blocked_response():
    candidate = SimpleNamespace(finish_reason="SAFETY")
    response = SimpleNamespace(
        text=None,
        candidates=[candidate],
    )

    with (
        patch.object(
            assistant_service,
            "GEMINI_API_KEY",
            "test-key",
        ),
        patch.object(
            assistant_service,
            "generate_gemini_chat_content",
            return_value=response,
        ),
    ):
        result = assistant_service.generate_assistant_response(create_request())

    assert result["error"] == "moderated"
    assert result["route"] is None
    assert result["reply"] is None


def _run(text):
    response = SimpleNamespace(text=text, candidates=[])
    with (
        patch.object(assistant_service, "GEMINI_API_KEY", "test-key"),
        patch.object(
            assistant_service,
            "generate_gemini_chat_content",
            return_value=response,
        ) as mock_gemini,
    ):
        result = assistant_service.generate_assistant_response(create_request())
    return result, mock_gemini


def test_scope_rules_are_passed_to_model():
    _, mock_gemini = _run("Python loops repeat instructions.")
    system_instruction = mock_gemini.call_args.kwargs["system_instruction"]

    assert "Scope rules" in system_instruction
    assert "SCOPE:OUT" in system_instruction
    assert "Explain Python loops" not in system_instruction


def test_out_of_scope_reply_is_refused():
    result, _ = _run("SCOPE:OUT Here is a script to scrape Instagram")

    assert result["refused"] is True
    assert result["reply"] == assistant_service.MESSAGES["out_of_scope"]
    assert "Instagram" not in result["reply"]


def test_in_scope_reply_is_not_refused():
    result, _ = _run("Python loops repeat instructions.")

    assert result["refused"] is False


def test_quoted_marker_is_not_a_refusal():
    result, _ = _run("The string SCOPE:OUT is a marker.")
    assert not result["refused"]


def test_verified_identifiers_stay_out_of_prompts():
    request = create_request()
    payload = request.model_dump()
    request = type(request)(**{**payload, "userId": "private-uid", "courseId": 123456})
    with (
        patch.object(assistant_service, "GEMINI_API_KEY", "test-key"),
        patch.object(
            assistant_service,
            "generate_gemini_chat_content",
            return_value=SimpleNamespace(text="OK", candidates=[]),
        ) as model,
    ):
        assistant_service.generate_assistant_response(request)
    assert "private-uid" not in str(model.call_args)
    assert "123456" not in str(model.call_args)
