from __future__ import annotations

from typing import Literal

from pydantic import BaseModel, Field, field_validator


class SummaryRequest(BaseModel):
    topic: str = Field(..., min_length=1, max_length=200)
    reading_level: Literal["beginner", "intermediate", "advanced"] | None = None

    @field_validator("topic")
    @classmethod
    def topic_not_blank(cls, value: str) -> str:
        value = value.strip()
        if not value:
            raise ValueError("topic must not be blank")
        return value


class SummaryResponse(BaseModel):
    introduction: str = Field(..., min_length=1, max_length=1000)

    key_concepts: list[str] = Field(..., min_length=1, max_length=8)

    @field_validator("introduction")
    @classmethod
    def intro_not_blank(cls, value: str) -> str:
        value = value.strip()

        if not value:
            raise ValueError("introduction must not be blank")

        return value

    @field_validator("key_concepts", mode="before")
    @classmethod
    def check_concept_count(cls, value: list[str]) -> list[str]:
        if isinstance(value, list) and len(value) > 8:
            raise ValueError("key_concepts cannot contain more than 8 items")

        return value

    @field_validator("key_concepts")
    @classmethod
    def concepts_not_blank(cls, value: list[str]) -> list[str]:
        cleaned: list[str] = []
        seen: set[str] = set()

        for item in value:
            concept = item.strip()

            if not concept:
                continue

            if len(concept) > 250:
                raise ValueError("Each key concept must not exceed 250 characters")

            normalized = concept.casefold()

            if normalized in seen:
                continue

            seen.add(normalized)
            cleaned.append(concept)

        if not cleaned:
            raise ValueError("key_concepts must contain at least one item")

        return cleaned
