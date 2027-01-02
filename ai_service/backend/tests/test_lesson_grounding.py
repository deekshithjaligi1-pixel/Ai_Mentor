from types import SimpleNamespace
from unittest.mock import patch

from backend.schemas.assistant import AssistantRequest
from backend.services import assistant_service, model_streams


def test_lesson_text_is_separate_from_instructions():
    request = AssistantRequest(
        message="Explain the example", context="Learner", lessonContext="A loop repeats."
    )
    instruction, contents = assistant_service.prepare_assistant_prompt(request)
    assert "NOT_IN_LESSON:" in instruction
    assert "A loop repeats." not in instruction
    assert "<lesson_context>" in contents[-1]["parts"][0]["text"]
    assert "A loop repeats." in contents[-1]["parts"][0]["text"]


def test_missing_answer_is_marked_in_json_response():
    request = AssistantRequest(message="Question", context="Learner", lessonContext="Lesson")
    response = SimpleNamespace(text="NOT_IN_LESSON: This topic is not covered.", candidates=[])
    with (
        patch.object(assistant_service, "GEMINI_API_KEY", "test"),
        patch.object(assistant_service, "generate_gemini_chat_content", return_value=response),
    ):
        result = assistant_service.generate_assistant_response(request)
    assert result["notInLesson"] is True
    assert result["reply"] == "This topic is not covered."


def test_stream_hides_marker_and_reports_missing_answer():
    request = AssistantRequest(message="Question", context="Learner", lessonContext="Lesson")
    chunks = iter(
        SimpleNamespace(text=text, candidates=[])
        for text in ["NOT_IN_", "LESSON:", " This topic is not covered."]
    )
    with (
        patch.object(model_streams, "GEMINI_API_KEY", "test"),
        patch.object(model_streams, "gemini_stream", return_value=chunks),
    ):
        events = list(model_streams.assistant_events(request))
    assert "NOT_IN_LESSON" not in "".join(events)
    assert '"notInLesson": true' in events[-1]
