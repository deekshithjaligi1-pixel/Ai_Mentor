from pydantic import ValidationError
import pytest

from backend.schemas.lessons import QuizQuestion


def test_valid_options_preserve_correct_index():
    question = QuizQuestion(
        question="Which is the largest planet?",
        options=["Earth", "Venus", "Mars", "Jupiter"],
        correct_index=3,
        explanation="Jupiter is the largest planet.",
    )

    assert question.options == ["Earth", "Venus", "Mars", "Jupiter"]
    assert question.correct_index == 3


def test_duplicate_options_are_rejected():
    with pytest.raises(ValidationError):
        QuizQuestion(
            question="Which is a planet?",
            options=["Earth", " earth ", "Venus", "Mars"],
            correct_index=0,
            explanation="Earth is a planet.",
        )


def test_blank_option_is_rejected():
    with pytest.raises(ValidationError):
        QuizQuestion(
            question="Which is a planet?",
            options=["Earth", "", "Venus", "Mars"],
            correct_index=0,
            explanation="Earth is a planet.",
        )


def test_whitespace_only_option_is_rejected():
    with pytest.raises(ValidationError):
        QuizQuestion(
            question="Which is a planet?",
            options=["Earth", "   ", "Venus", "Mars"],
            correct_index=0,
            explanation="Earth is a planet.",
        )


def test_case_insensitive_duplicate_options_are_rejected():
    with pytest.raises(ValidationError):
        QuizQuestion(
            question="Which is a planet?",
            options=["Earth", "EARTH", "Venus", "Mars"],
            correct_index=0,
            explanation="Earth is a planet.",
        )


def test_invalid_quiz_choices_trigger_retry():
    import json
    from types import SimpleNamespace
    from unittest.mock import patch

    from backend.schemas.lessons import QuizRequest, QuizResponse
    from backend.services.providers import manager

    invalid_data = {
        "questions": [
            {
                "question": f"Question {i}",
                "options": ["Earth", " earth ", "Venus", "Mars"],
                "correct_index": 0,
                "explanation": "Explanation.",
            }
            for i in range(4)
        ]
    }

    valid_data = {
        "questions": [
            {
                "question": f"Question {i}",
                "options": ["Earth", "Venus", "Mars", "Jupiter"],
                "correct_index": 3,
                "explanation": "Jupiter is correct.",
            }
            for i in range(4)
        ]
    }

    with (
        patch.object(
            manager,
            "generate_gemini_content",
            side_effect=[
                SimpleNamespace(text=json.dumps(invalid_data)),
                SimpleNamespace(text=json.dumps(valid_data)),
            ],
        ) as gemini,
        patch.object(manager, "generate_groq_content") as groq,
    ):
        result = manager.generate_quiz(QuizRequest(lesson="A lesson about planets."))

    assert isinstance(result, QuizResponse)
    assert gemini.call_count == 2
    groq.assert_not_called()
    assert result.questions[0].correct_index == 3
