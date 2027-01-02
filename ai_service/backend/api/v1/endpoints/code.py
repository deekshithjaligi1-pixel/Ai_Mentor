from fastapi import APIRouter, Depends, Request
from backend.schemas.lessons import ExplainCodeRequest, ExplainCodeResponse
from backend.services.providers import manager as provider_manager

from backend.services.concurrency import run_bounded
from backend.services.rate_limiter import enforce_rate_limit


async def enforce_interactive_rate_limit(request: Request):
    await enforce_rate_limit(request, category="interactive")


router = APIRouter()


@router.post(
    "/explain-code",
    response_model=ExplainCodeResponse,
    dependencies=[Depends(enforce_interactive_rate_limit)],
)
async def explain_code(data: ExplainCodeRequest) -> ExplainCodeResponse:
    return await run_bounded(provider_manager.explain_code, data)
