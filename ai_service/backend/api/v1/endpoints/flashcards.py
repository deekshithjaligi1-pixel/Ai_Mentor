from fastapi import APIRouter, Depends, Request
from backend.schemas.lessons import Flashcard, FlashcardRequest
from backend.services.providers import manager as provider_manager

from backend.services.concurrency import run_bounded
from backend.services.rate_limiter import enforce_rate_limit


async def enforce_interactive_rate_limit(request: Request):
    await enforce_rate_limit(request, category="interactive")


router = APIRouter()


@router.post(
    "/generate-flashcards",
    response_model=list[Flashcard],
    dependencies=[Depends(enforce_interactive_rate_limit)],
)
async def generate_flashcards(data: FlashcardRequest):
    return await run_bounded(provider_manager.generate_flashcards, data)
