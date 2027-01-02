from fastapi import APIRouter, Depends, Request
from fastapi.responses import StreamingResponse
from backend.schemas.lessons import SyllabusRequest, SyllabusResponse
from backend.services.providers import manager as provider_manager
from backend.services.model_streams import syllabus_events
from backend.services.streaming import SSE_HEADERS

from backend.services.rate_limiter import enforce_rate_limit


async def enforce_interactive_rate_limit(request: Request):
    await enforce_rate_limit(request, category="interactive")


router = APIRouter()


@router.post(
    "/generate-syllabus",
    response_model=SyllabusResponse,
    dependencies=[Depends(enforce_interactive_rate_limit)],
)
def generate_syllabus(data: SyllabusRequest, request: Request = None):
    """
    Generate a structured course syllabus using AI.

    Tries Gemini first and falls back to Groq if Gemini fails.
    This endpoint is synchronous and may take several seconds to complete.

    Returns:
        A JSON object containing generated modules and lessons,
        or an error message if both AI providers fail.
    """
    if request and "text/event-stream" in request.headers.get("accept", ""):
        return StreamingResponse(
            syllabus_events(data), media_type="text/event-stream", headers=SSE_HEADERS
        )
    return provider_manager.generate_syllabus(data)
