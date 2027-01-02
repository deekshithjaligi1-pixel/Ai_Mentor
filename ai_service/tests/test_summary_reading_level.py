import json
from types import SimpleNamespace
from unittest.mock import patch

import pytest

from backend.schemas.summary import SummaryRequest, SummaryResponse
from backend.services.providers import manager


@pytest.mark.parametrize(
    ("reading_level", "expected_instruction"),
    [
        ("beginner", "beginner-friendly language"),
        ("intermediate", "technical terminology"),
        ("advanced", "in-depth and rigorous explanation"),
    ],
)
def test_gemini_summary_respects_reading_level(reading_level, expected_instruction):
    response_data = {
        "introduction": "A Python introduction.",
        "key_concepts": ["Python", "Programming"],
    }

    with patch.object(
        manager,
        "generate_gemini_content",
        return_value=SimpleNamespace(text=json.dumps(response_data)),
    ) as gemini:
        result = manager.generate_summary(
            SummaryRequest(topic="Python", reading_level=reading_level)
        )

    assert isinstance(result, SummaryResponse)
    system_instruction = gemini.call_args.args[0]
    assert expected_instruction in system_instruction


@pytest.mark.parametrize(
    ("reading_level", "expected_instruction"),
    [
        ("beginner", "beginner-friendly language"),
        ("intermediate", "technical terminology"),
        ("advanced", "in-depth and rigorous explanation"),
    ],
)
def test_groq_fallback_respects_reading_level(reading_level, expected_instruction):
    response_data = {
        "introduction": "A Python introduction.",
        "key_concepts": ["Python", "Programming"],
    }

    groq_response = SimpleNamespace(
        choices=[SimpleNamespace(message=SimpleNamespace(content=json.dumps(response_data)))]
    )

    with (
        patch.object(
            manager,
            "generate_gemini_content",
            side_effect=Exception("Gemini unavailable"),
        ),
        patch.object(manager, "get_groq_client", return_value=object()),
        patch.object(
            manager,
            "generate_groq_content",
            return_value=groq_response,
        ) as groq,
    ):
        result = manager.generate_summary(
            SummaryRequest(topic="Python", reading_level=reading_level)
        )

    assert isinstance(result, SummaryResponse)
    system_instruction = groq.call_args.args[0]
    assert expected_instruction in system_instruction


def test_summary_without_reading_level_preserves_default_prompt():
    response_data = {
        "introduction": "A Python introduction.",
        "key_concepts": ["Python", "Programming"],
    }

    with patch.object(
        manager,
        "generate_gemini_content",
        return_value=SimpleNamespace(text=json.dumps(response_data)),
    ) as gemini:
        manager.generate_summary(SummaryRequest(topic="Python"))

    system_instruction = gemini.call_args.args[0]
    assert "Reading level requirements:" not in system_instruction
