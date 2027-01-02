import json
import sys
from pathlib import Path
from types import SimpleNamespace
from unittest.mock import patch

import pytest
from fastapi import HTTPException

from backend.schemas.lessons import ExplainCodeRequest, FlashcardRequest
from backend.services.providers import manager
from backend.utils import logging_utils

BACKEND_PATH = Path(__file__).resolve().parents[1] / "backend"
sys.path.insert(0, str(BACKEND_PATH))

import api


def test_log_event_does_not_emit_unapproved_sensitive_fields(caplog):
    secret_topic = "FAKE_TOPIC_SENTINEL"
    secret_preferences = "PRIVATE_PREFERENCES_456"
    secret_error = "PRIVATE_PROVIDER_ERROR_789"

    with caplog.at_level("INFO", logger=logging_utils.logger.name):
        logging_utils.log_event(
            "INFO",
            "Lesson generation started",
            job="safe-job-123",
            topic=secret_topic,
            preferences=secret_preferences,
            error=secret_error,
        )

    assert "safe-job-123" in caplog.text
    assert secret_topic not in caplog.text
    assert secret_preferences not in caplog.text
    assert secret_error not in caplog.text


def test_log_event_preserves_safe_provider_metadata(caplog):
    with caplog.at_level("INFO", logger=logging_utils.logger.name):
        logging_utils.log_event(
            "INFO",
            "Lesson script generated",
            provider="gemini",
            words=50,
        )

    assert "provider=gemini" in caplog.text
    assert "words=50" in caplog.text


@pytest.mark.asyncio
async def test_provider_failures_do_not_leak_exception_messages(caplog):
    job_id = "safe-job-456"
    private_gemini_error = "PRIVATE_GEMINI_RESPONSE_123"
    private_groq_error = "PRIVATE_GROQ_RESPONSE_456"
    request = api.LessonRequest(
        course="Computer Science",
        topic="Private topic",
        celebrity="modi",
    )

    with (
        patch(
            "api.gemini_client.models.generate_content",
            side_effect=Exception(private_gemini_error),
        ),
        patch(
            "api.groq_client.chat.completions.create",
            side_effect=Exception(private_groq_error),
        ),
        caplog.at_level("INFO", logger=logging_utils.logger.name),
    ):
        await api.process_lesson(request, job_id)

    assert private_gemini_error not in caplog.text
    assert private_groq_error not in caplog.text

    status = api.job_status[job_id]
    assert status["status"] == "failed"
    assert status["error"] == status["reason"]
    assert private_gemini_error not in status["error"]
    assert private_groq_error not in status["error"]
    assert "Private topic" not in caplog.text
    assert "modi" not in caplog.text


def test_log_event_rejects_non_ascii_message(caplog):
    private_message = "PRIVATE_TOPIC_秘密"

    with caplog.at_level("INFO", logger=logging_utils.logger.name):
        logging_utils.log_event("INFO", private_message)

    assert private_message not in caplog.text
    assert "Log event omitted: invalid message" in caplog.text


def test_log_event_rejects_unsafe_approved_field_values(caplog):
    with caplog.at_level("INFO", logger=logging_utils.logger.name):
        logging_utils.log_event(
            "INFO",
            "Lesson generation started",
            provider="PRIVATE_TOPIC_SENTINEL",
            job=r"C:\Users\someone\private-file",
            words=True,
            duration=float("inf"),
        )

    assert "PRIVATE_TOPIC_SENTINEL" not in caplog.text
    assert r"C:\Users\someone\private-file" not in caplog.text
    assert "words=True" not in caplog.text
    assert "duration=inf" not in caplog.text


def test_log_event_rejects_unapproved_model(caplog):
    private_model = "PRIVATE_MODEL_SENTINEL"

    with caplog.at_level("INFO", logger=logging_utils.logger.name):
        logging_utils.log_event("INFO", "Lesson script generated", model=private_model)

    assert private_model not in caplog.text
    assert "model=" not in caplog.text


def test_flashcard_provider_failures_redact_secrets_and_payloads(caplog, capsys):
    gemini_key = "FAKE_GEMINI_API_KEY_SENTINEL_12345"
    groq_key = "FAKE_GROQ_API_KEY_SENTINEL_67890"
    auth_header = "Authorization: Bearer fake-bearer-token-sentinel"
    transcript_body = "PRIVATE_TRANSCRIPT_BODY_999"
    gemini_payload = '{"error":{"message":"GEMINI_RAW_PAYLOAD_SECRET"}}'
    groq_payload = '{"choices":[{"message":"GROQ_RAW_PAYLOAD_SECRET"}]}'

    gemini_exc = RuntimeError(
        f"api_key={gemini_key} {auth_header} body={transcript_body} payload={gemini_payload}"
    )
    groq_exc = RuntimeError(
        f"api_key={groq_key} {auth_header} body={transcript_body} payload={groq_payload}"
    )

    request = FlashcardRequest(transcript=transcript_body, count=5)

    with (
        patch.object(manager, "generate_gemini_content", side_effect=gemini_exc),
        patch.object(manager, "get_groq_client", return_value=object()),
        patch.object(manager, "generate_groq_content", side_effect=groq_exc),
        caplog.at_level("INFO"),
        pytest.raises(HTTPException) as exc_info,
    ):
        manager.generate_flashcards(request)

    assert exc_info.value.status_code == 503
    captured = capsys.readouterr()
    combined_output = caplog.text + captured.out + captured.err

    for secret in (
        gemini_key,
        groq_key,
        auth_header,
        "fake-bearer-token-sentinel",
        transcript_body,
        gemini_payload,
        groq_payload,
        "GEMINI_RAW_PAYLOAD_SECRET",
        "GROQ_RAW_PAYLOAD_SECRET",
    ):
        assert secret not in combined_output
        assert secret not in str(exc_info.value.detail)

    assert "Gemini flashcard generation failed" in caplog.text
    assert "Flashcard generation attempt failed" in caplog.text
    assert "error=processing_error" in caplog.text


def test_flashcard_gemini_failure_with_groq_fallback_redacts_logs(caplog, capsys):
    gemini_key = "FAKE_GEMINI_FALLBACK_KEY_SENTINEL"
    auth_header = "Authorization: Bearer fake-fallback-auth-sentinel"
    transcript_body = "PRIVATE_FALLBACK_TRANSCRIPT"
    provider_payload = '{"candidates":[{"content":"RAW_PAYLOAD"}]}'
    cards = [
        {
            "id": index,
            "front": f"Question {index}?",
            "back": f"Answer {index}",
            "hint": f"Hint {index}",
        }
        for index in range(1, 6)
    ]

    with (
        patch.object(
            manager,
            "generate_gemini_content",
            side_effect=RuntimeError(
                f"{gemini_key} {auth_header} {transcript_body} {provider_payload}"
            ),
        ),
        patch.object(manager, "get_groq_client", return_value=object()),
        patch.object(
            manager,
            "generate_groq_content",
            return_value=SimpleNamespace(
                choices=[SimpleNamespace(message=SimpleNamespace(content=json.dumps(cards)))]
            ),
        ),
        caplog.at_level("INFO"),
    ):
        result = manager.generate_flashcards(FlashcardRequest(transcript=transcript_body, count=5))

    assert len(result) == 5
    captured = capsys.readouterr()
    combined_output = caplog.text + captured.out + captured.err
    for secret in (gemini_key, auth_header, transcript_body, provider_payload):
        assert secret not in combined_output
    assert "Gemini flashcard generation failed" in caplog.text


def test_explain_code_provider_failures_redact_secrets_and_payloads(caplog, capsys):
    gemini_key = "FAKE_EXPLAIN_GEMINI_KEY_SENTINEL"
    groq_key = "FAKE_EXPLAIN_GROQ_KEY_SENTINEL"
    auth_header = "Authorization: Bearer fake-explain-token-sentinel"
    code_body = "secret_token = 'PRIVATE_CODE_BODY_111'"
    gemini_payload = '{"error":{"details":"GEMINI_EXPLAIN_RAW_PAYLOAD"}}'
    groq_payload = '{"error":{"details":"GROQ_EXPLAIN_RAW_PAYLOAD"}}'

    gemini_exc = RuntimeError(
        f"key={gemini_key} {auth_header} code={code_body} payload={gemini_payload}"
    )
    groq_exc = RuntimeError(f"key={groq_key} {auth_header} code={code_body} payload={groq_payload}")

    request = ExplainCodeRequest(code=code_body, language="python", mode="explain")

    with (
        patch.object(manager.gemini_provider, "explain_code", side_effect=gemini_exc),
        patch.object(manager.groq_provider, "explain_code", side_effect=groq_exc),
        caplog.at_level("INFO"),
        pytest.raises(HTTPException) as exc_info,
    ):
        manager.explain_code(request)

    assert exc_info.value.status_code == 502
    assert exc_info.value.detail == "Both AI providers failed to analyze the code."
    assert exc_info.value.__cause__ is None

    captured = capsys.readouterr()
    combined_output = caplog.text + captured.out + captured.err

    for secret in (
        gemini_key,
        groq_key,
        auth_header,
        "fake-explain-token-sentinel",
        code_body,
        "PRIVATE_CODE_BODY_111",
        gemini_payload,
        groq_payload,
        "GEMINI_EXPLAIN_RAW_PAYLOAD",
        "GROQ_EXPLAIN_RAW_PAYLOAD",
    ):
        assert secret not in combined_output
        assert secret not in str(exc_info.value.detail)

    assert "Gemini code analysis failed" in caplog.text
    assert "Groq code analysis failed" in caplog.text
    assert "error=processing_error" in caplog.text
