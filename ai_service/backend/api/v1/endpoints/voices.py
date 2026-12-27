from typing import Annotated
from fastapi import APIRouter, Query
from pydantic import BaseModel
import backend.voices as voices

router = APIRouter()


class VoiceEntry(BaseModel):
    voice_id: str
    name: str
    gender: str
    language: str
    accent: str
    description: str


class VoiceCatalog(BaseModel):
    voices: list[VoiceEntry]


@router.get("/voices", response_model=VoiceCatalog)
def get_voices(
    language: Annotated[str | None, Query(min_length=1, max_length=50)] = None,
    gender: Annotated[str | None, Query(min_length=1, max_length=20)] = None,
):
    return {
        "voices": voices.get_all_voices(
            language=language,
            gender=gender,
        )
    }
