import json
from types import SimpleNamespace

import pytest
from fastapi import HTTPException

from backend.schemas.lessons import FlashcardRequest
from backend.services.providers import manager


def _make_cards(ids: list[int]) -> list[dict]:
    return [
        {
            "id": card_id,
            "front": f"Question {index}?",
            "back": f"Answer {index}.",
            "hint": f"Hint {index}",
        }
        for index, card_id in enumerate(ids, start=1)
    ]


@pytest.mark.parametrize(
    "raw_ids",
    [
        [7, 7, 9, 12, 15],
        [100, 200, 300, 400, 500],
    ],
)
def test_generate_flashcards_renumbers_five_cards_preserving_content(monkeypatch, raw_ids):
    payload = _make_cards(raw_ids)
    request = FlashcardRequest(transcript="Solar and wind basics.", count=5)

    monkeypatch.setattr(
        manager,
        "generate_gemini_content",
        lambda *args, **kwargs: SimpleNamespace(text=json.dumps(payload)),
    )

    result = manager.generate_flashcards(request)

    assert [card.id for card in result] == [1, 2, 3, 4, 5]
    assert [(card.front, card.back, card.hint) for card in result] == [
        (c["front"], c["back"], c["hint"]) for c in payload
    ]


def test_generate_flashcards_renumbers_ten_cards(monkeypatch):
    raw_ids = [42, 42, 99, 5, 18, 18, 77, 8, 63, 1000]
    payload = _make_cards(raw_ids)
    request = FlashcardRequest(transcript="Ten distinct concepts.", count=10)

    monkeypatch.setattr(
        manager,
        "generate_gemini_content",
        lambda *args, **kwargs: SimpleNamespace(text=json.dumps(payload)),
    )

    result = manager.generate_flashcards(request)

    assert [card.id for card in result] == list(range(1, 11))
    assert [(card.front, card.back, card.hint) for card in result] == [
        (c["front"], c["back"], c["hint"]) for c in payload
    ]


@pytest.mark.parametrize(
    "raw_ids,count",
    [
        ([7, 7, 9, 12, 15], 5),
        ([50, 50, 12, 19, 3, 88, 88, 9, 101, 250], 10),
    ],
)
def test_generate_flashcards_renumbers_identically_on_groq_fallback(monkeypatch, raw_ids, count):
    payload = _make_cards(raw_ids)
    request = FlashcardRequest(transcript="Fallback path transcript.", count=count)

    def fail_gemini(*args, **kwargs):
        raise RuntimeError("gemini unavailable")

    monkeypatch.setattr(manager, "generate_gemini_content", fail_gemini)
    monkeypatch.setattr(manager, "get_groq_client", lambda: object())
    monkeypatch.setattr(
        manager,
        "generate_groq_content",
        lambda *args, **kwargs: SimpleNamespace(
            choices=[SimpleNamespace(message=SimpleNamespace(content=json.dumps(payload)))]
        ),
    )

    result = manager.generate_flashcards(request)

    assert [card.id for card in result] == list(range(1, count + 1))
    assert [(card.front, card.back, card.hint) for card in result] == [
        (c["front"], c["back"], c["hint"]) for c in payload
    ]


def test_generate_flashcards_rejects_zero_id(monkeypatch):
    payload = _make_cards([0, 2, 3, 4, 5])
    request = FlashcardRequest(transcript="Invalid zero id case.", count=5)

    monkeypatch.setattr(
        manager,
        "generate_gemini_content",
        lambda *args, **kwargs: SimpleNamespace(text=json.dumps(payload)),
    )

    with pytest.raises(HTTPException) as exc_info:
        manager.generate_flashcards(request)

    assert exc_info.value.status_code == 503
