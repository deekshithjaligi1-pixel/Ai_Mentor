from __future__ import annotations

import json
from typing import Any

from fastapi import HTTPException
import httpx
from groq import APITimeoutError

from backend.schemas.lessons import (
    ExplainCodeRequest,
    ExplainCodeResponse,
    Flashcard,
    FlashcardRequest,
    LessonRequest,
    QuizRequest,
    QuizResponse,
    SyllabusRequest,
)
from backend.schemas.summary import SummaryRequest, SummaryResponse
from backend.services.providers.base import UNTRUSTED_INPUT_INSTRUCTION
from backend.services.providers.gemini_provider import (
    GeminiProvider,
    generate_gemini_content,
)
from backend.services.providers.groq_provider import (
    GroqProvider,
    generate_groq_content,
    get_groq_client,
)
from backend.services.providers.validation import (
    ProviderGenerationError,
    validate_lesson_script,
)
from backend.utils.logging_utils import log_event, short_error

gemini_provider = GeminiProvider()
groq_provider = GroqProvider()


def generate_lesson_script(data: LessonRequest) -> tuple[str, str, str]:
    """Generate lesson script using Gemini, falling back to Groq upon failure."""
    gemini_failure = ""
    try:
        script, provider, model = gemini_provider.generate_lesson_script(data)
        return validate_lesson_script(script), provider, model
    except Exception as gemini_error:
        gemini_failure = short_error(gemini_error)
        log_event(
            "WARN",
            "Gemini lesson generation failed",
            error=gemini_failure,
        )

    log_event("RUN", "Trying Groq fallback for lesson script")
    try:
        script, provider, model = groq_provider.generate_lesson_script(data)
        return validate_lesson_script(script), provider, model
    except Exception as groq_error:
        raise ProviderGenerationError(
            "LLM generation failed: primary provider (Gemini) failed: "
            f"{gemini_failure}; fallback provider (Groq) failed: "
            f"{short_error(groq_error)}"
        ) from groq_error


def generate_syllabus(data: SyllabusRequest) -> dict[str, Any]:
    """Generate course syllabus using Gemini, falling back to Groq upon failure."""
    try:
        return gemini_provider.generate_syllabus(data)
    except Exception as gemini_error:
        log_event(
            "WARN",
            "Gemini syllabus generation failed; trying Groq",
            error=short_error(gemini_error),
        )

        try:
            return groq_provider.generate_syllabus(data)
        except Exception as groq_error:
            log_event(
                "ERROR",
                "Groq syllabus generation failed",
                error=short_error(groq_error),
            )
            raise HTTPException(
                status_code=503,
                detail="Failed to generate syllabus",
            ) from groq_error


def _is_timeout_error(error: Exception) -> bool:
    """Return True when an exception represents a provider timeout."""
    return isinstance(error, (TimeoutError, httpx.TimeoutException, APITimeoutError))


def generate_quiz(data: QuizRequest) -> QuizResponse:
    """Generate quiz using Gemini with Groq fallback across up to 2 attempts."""
    for attempt in range(2):
        log_event("RUN", "Generating quiz", attempt=f"{attempt + 1}/2")
        gemini_timed_out = False
        try:
            quiz = gemini_provider.generate_quiz(data)
            log_event("OK", "Quiz generated and validated")
            return quiz
        except Exception as gemini_error:
            gemini_timed_out = _is_timeout_error(gemini_error)
            log_event(
                "WARN",
                "Gemini quiz generation failed",
                attempt=attempt + 1,
                error=short_error(gemini_error),
            )

        log_event("RUN", "Trying Groq fallback")
        groq_timed_out = False
        try:
            quiz = groq_provider.generate_quiz(data)
            log_event("OK", "Quiz generated and validated")
            return quiz
        except Exception as groq_error:
            groq_timed_out = _is_timeout_error(groq_error)
            log_event(
                "WARN",
                "Quiz generation attempt failed",
                attempt=attempt + 1,
                error=short_error(groq_error),
            )

        if gemini_timed_out and groq_timed_out:
            break

    raise HTTPException(
        status_code=503,
        detail="Failed to generate quiz",
    )


def normalize_question(question: str) -> str:
    return " ".join(question.split()).casefold()


def generate_flashcards(data: FlashcardRequest) -> list[Flashcard]:
    """Generate study flashcards with Gemini and Groq fallback across up to 2 attempts."""
    system_instruction = f"""
    {UNTRUSTED_INPUT_INSTRUCTION}

    Create the requested number of study flashcards from the lesson transcript
    in the JSON data. Focus on distinct, important concepts and concise question-
    and-answer pairs. Do not introduce facts that are not supported by the
    transcript. Return only a valid JSON array, without markdown or code fences,
    containing objects with id, front, back, and hint fields. Each card must
    have a unique question and useful hint. Number IDs from 1 through the
    requested count.
    """
    user_data = {
        "count": data.count,
        "transcript": data.transcript,
    }

    for attempt in range(2):
        try:
            try:
                response = generate_gemini_content(
                    system_instruction,
                    user_data,
                )
                text = response.text.strip()
            except Exception as gemini_error:
                log_event(
                    "WARN",
                    "Gemini flashcard generation failed",
                    attempt=attempt + 1,
                    error=short_error(gemini_error),
                )
                if not get_groq_client():
                    raise
                groq_response = generate_groq_content(
                    system_instruction,
                    user_data,
                    max_tokens=3000,
                    temperature=0.4,
                )
                text = groq_response.choices[0].message.content.strip()

            if text.startswith("```"):
                text = text.split("\n", 1)[-1]
                if text.endswith("```"):
                    text = text[:-3]

            flashcard_data = json.loads(text.strip())
            if not isinstance(flashcard_data, list) or len(flashcard_data) != data.count:
                raise ValueError(f"Expected exactly {data.count} flashcards.")

            cards = [Flashcard.model_validate(card) for card in flashcard_data]
            if len({normalize_question(card.front) for card in cards}) != data.count:
                raise ValueError("Flashcard questions must be unique.")

            return [
                Flashcard.model_validate({**card.model_dump(), "id": index})
                for index, card in enumerate(cards, start=1)
            ]
        except Exception as error:
            log_event(
                "WARN",
                "Flashcard generation attempt failed",
                attempt=attempt + 1,
                error=short_error(error),
            )

    raise HTTPException(
        status_code=503,
        detail="Failed to generate flashcards",
    )


def generate_summary(data: SummaryRequest) -> SummaryResponse:
    """Generate an introduction and key concepts using Gemini with Groq fallback."""
    reading_level_instructions = {
        "beginner": (
            "Use simple, beginner-friendly language. Explain unfamiliar terms "
            "in everyday words, include relatable examples where useful, and "
            "avoid unnecessary technical jargon."
        ),
        "intermediate": (
            "Use appropriate technical terminology and provide supporting "
            "explanations so learners can understand the concepts clearly."
        ),
        "advanced": (
            "Provide an in-depth and rigorous explanation. Include technical "
            "details, nuanced concepts, and mathematical foundations where "
            "relevant. Assume familiarity with the fundamentals."
        ),
    }

    reading_level_instruction = ""
    if data.reading_level is not None:
        reading_level_instruction = (
            "\n\nReading level requirements:\n" + reading_level_instructions[data.reading_level]
        )

    system_instruction = (
        f"""
    {UNTRUSTED_INPUT_INSTRUCTION}

    Write a lesson summary for the topic in the JSON data. Respond with ONLY a
    valid JSON object, without markdown or code fences, using this structure:
    {{
      "introduction": "A clear introduction paragraph of 3 to 5 sentences.",
      "key_concepts": ["Concept 1", "Concept 2"]
    }}

    Requirements:
    - The introduction must contain between 1 and 1000 characters.
    - Provide 5 to 8 key concepts.
    - Each key concept must contain between 1 and 250 characters.
    - Each key concept must be a short, distinct phrase or a single sentence.
    - Do not include empty or duplicate concepts.
    - Do not include any other fields.
    """
        + reading_level_instruction
    )

    user_data = {"topic": data.topic}

    for attempt in range(2):
        try:
            log_event("RUN", "Generating summary", attempt=f"{attempt + 1}/2")
            try:
                response = generate_gemini_content(
                    system_instruction,
                    user_data,
                )
                text = response.text.strip()
            except Exception as gemini_error:
                log_event(
                    "WARN",
                    "Gemini summary generation failed",
                    error=short_error(gemini_error),
                )
                if not get_groq_client():
                    raise
                groq_response = generate_groq_content(
                    system_instruction,
                    user_data,
                    max_tokens=1500,
                    temperature=0.4,
                )
                text = groq_response.choices[0].message.content.strip()

            if text.startswith("```"):
                text = text.split("\n", 1)[-1]
                if text.endswith("```"):
                    text = text[:-3]

            summary = SummaryResponse.model_validate(json.loads(text.strip()))
            log_event("OK", "Summary generated and validated")
            return summary

        except Exception as error:
            log_event(
                "WARN",
                "Summary generation attempt failed",
                attempt=attempt + 1,
                error=short_error(error),
            )

    raise HTTPException(
        status_code=503,
        detail="Failed to generate summary",
    )


def explain_code(data: ExplainCodeRequest) -> ExplainCodeResponse:
    """Explain, debug, or optimize code using Gemini with Groq fallback."""
    try:
        return ExplainCodeResponse.model_validate(gemini_provider.explain_code(data))
    except Exception as gemini_error:
        log_event(
            "WARN",
            "Gemini code analysis failed",
            error=short_error(gemini_error),
        )
        try:
            return ExplainCodeResponse.model_validate(groq_provider.explain_code(data))
        except Exception as groq_error:
            log_event(
                "ERROR",
                "Groq code analysis failed",
                error=short_error(groq_error),
            )
            raise HTTPException(
                status_code=502,
                detail="Both AI providers failed to analyze the code.",
            ) from None
