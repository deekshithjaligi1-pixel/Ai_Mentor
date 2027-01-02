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
        patch(
            "backend.services.providers.gemini_provider.generate_gemini_content",
            return_value=SimpleNamespace(text=json.dumps(invalid_data)),
        ) as gemini,
        patch(
            "backend.services.providers.groq_provider.generate_groq_content",
            return_value=SimpleNamespace(
                choices=[SimpleNamespace(message=SimpleNamespace(content=json.dumps(valid_data)))]
            ),
        ) as groq,
    ):
        result = manager.generate_quiz(QuizRequest(lesson="A lesson about planets."))

    assert isinstance(result, QuizResponse)
    assert gemini.call_count == 1
    assert groq.call_count == 1
    assert result.questions[0].correct_index == 3


def make_question(options_count=4, correct_index=0):
    return QuizQuestion(
        question="Pick one.",
        options=["A", "B", "C", "D", "E"][:options_count],
        correct_index=correct_index,
        explanation="Because.",
    )


@pytest.mark.parametrize("index", [0, 3])
def test_quiz_rule_accepts_edge_indexes(index):
    assert make_question(correct_index=index).correct_index == index


@pytest.mark.parametrize("index", [-1, 4])
def test_quiz_rule_rejects_bad_indexes(index):
    with pytest.raises(ValidationError):
        make_question(correct_index=index)


@pytest.mark.parametrize("count", [3, 5])
def test_quiz_rule_rejects_wrong_option_count(count):
    with pytest.raises(ValidationError):
        make_question(options_count=count)


def test_quiz_rule_bad_index_triggers_retry():
    import json
    from types import SimpleNamespace
    from unittest.mock import patch

    from backend.schemas.lessons import QuizRequest
    from backend.services.providers import manager

    def payload(index):
        question = make_question().model_dump()
        question["correct_index"] = index
        return json.dumps({"questions": [question] * 4})

    with (
        patch(
            "backend.services.providers.gemini_provider.generate_gemini_content",
            return_value=SimpleNamespace(text=payload(4)),
        ) as gemini,
        patch(
            "backend.services.providers.groq_provider.generate_groq_content",
            return_value=SimpleNamespace(
                choices=[SimpleNamespace(message=SimpleNamespace(content=payload(3)))]
            ),
        ) as groq,
    ):
        result = manager.generate_quiz(QuizRequest(lesson="A lesson."))

    assert gemini.call_count == 1
    assert groq.call_count == 1
    assert result.questions[0].correct_index == 3


def test_invalid_quiz_choices_from_both_providers_retry_then_raise_503():
    import json
    from types import SimpleNamespace
    from unittest.mock import patch

    from fastapi import HTTPException

    from backend.schemas.lessons import QuizRequest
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

    with (
        patch(
            "backend.services.providers.gemini_provider.generate_gemini_content",
            return_value=SimpleNamespace(text=json.dumps(invalid_data)),
        ) as gemini,
        patch(
            "backend.services.providers.groq_provider.generate_groq_content",
            return_value=SimpleNamespace(
                choices=[SimpleNamespace(message=SimpleNamespace(content=json.dumps(invalid_data)))]
            ),
        ) as groq,
    ):
        with pytest.raises(HTTPException) as exc_info:
            manager.generate_quiz(QuizRequest(lesson="A lesson about planets."))

    assert exc_info.value.status_code == 503
    assert exc_info.value.detail == "Failed to generate quiz"
    assert gemini.call_count == 2
    assert groq.call_count == 2
