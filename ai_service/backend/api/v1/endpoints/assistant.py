from fastapi import APIRouter, Depends, Request
from fastapi.responses import StreamingResponse

from backend.schemas.assistant import AssistantRequest, AssistantResponse
from backend.services.assistant_service import generate_assistant_response
from backend.services.model_streams import assistant_events
from backend.services.streaming import SSE_HEADERS
from backend.utils.service_auth import verify_service_key

router = APIRouter()


@router.post(
    "/assistant/chat",
    response_model=AssistantResponse,
    dependencies=[Depends(verify_service_key)],
)
def assistant_chat(data: AssistantRequest, request: Request = None):
    if request and "text/event-stream" in request.headers.get("accept", ""):
        return StreamingResponse(
            assistant_events(data), media_type="text/event-stream", headers=SSE_HEADERS
        )
    return generate_assistant_response(data)
