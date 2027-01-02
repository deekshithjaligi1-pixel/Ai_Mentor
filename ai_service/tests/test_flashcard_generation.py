import json
from types import SimpleNamespace
from unittest.mock import patch

import pytest
from backend.schemas.lessons import FlashcardRequest
from backend.services.providers import manager
from fastapi import HTTPException


def make_cards(fronts):
    return [
        {
            "id": index,
            "front": front,
            "back": f"Answer {index}",
            "hint": f"Hint {index}",
        }
        for index, front in enumerate(fronts, start=1)
    ]


def test_normalize_question_collapses_whitespace_and_case():
    assert manager.normalize_question("What   is DNA?") == "what is dna?"
    assert manager.normalize_question("WHAT\tis DNA?") == "what is dna?"
    assert manager.normalize_question("What\nis DNA?") == "what is dna?"


def test_normalize_question_preserves_punctuation():
    assert manager.normalize_question("What is DNA?") != manager.normalize_question("What is DNA!")


def test_duplicate_flashcards_trigger_retry_and_preserve_count():
    invalid_cards = make_cards(
        [
            "What is DNA?",
            "What   is DNA?",
            "What is RNA?",
            "What is a cell?",
            "What is a gene?",
        ]
    )

    valid_cards = make_cards(
        [
            "What is DNA?",
            "What   is RNA?",
            "What is a cell?",
            "What is a gene?",
            "What is a chromosome?",
        ]
    )

    with (
        patch.object(
            manager,
            "generate_gemini_content",
            side_effect=[
                SimpleNamespace(text=json.dumps(invalid_cards)),
                SimpleNamespace(text=json.dumps(valid_cards)),
            ],
        ) as gemini,
        patch.object(manager, "generate_groq_content") as groq,
    ):
        result = manager.generate_flashcards(FlashcardRequest(transcript="Biology lesson", count=5))

    assert len(result) == 5
    assert gemini.call_count == 2
    groq.assert_not_called()

    # Original generated text must remain unchanged.
    assert result[1].front == "What   is RNA?"


def test_repeated_duplicate_flashcards_return_http_503():
    duplicate_cards = make_cards(
        [
            "What is DNA?",
            "What   is DNA?",
            "What is RNA?",
            "What is a cell?",
            "What is a gene?",
        ]
    )

    with (
        patch.object(
            manager,
            "generate_gemini_content",
            return_value=SimpleNamespace(text=json.dumps(duplicate_cards)),
        ) as gemini,
        patch.object(manager, "generate_groq_content") as groq,
        pytest.raises(HTTPException) as exc_info,
    ):
        manager.generate_flashcards(FlashcardRequest(transcript="Biology lesson", count=5))

    assert exc_info.value.status_code == 503
    assert exc_info.value.detail == "Failed to generate flashcards"
    assert gemini.call_count == 2
    groq.assert_not_called()
