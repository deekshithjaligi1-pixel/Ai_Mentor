import hashlib

from fastapi import APIRouter, Header, Path, Response

from backend import config
from backend.services.job_tracker import get_job_status, get_transcript_content
from backend.services.media_processor import BASE_DIR

router = APIRouter()

ACTIVE_JOB_STATUSES = frozenset({"queued", "processing"})


@router.get("/status/{job_id}")
def get_status(
    response: Response,
    job_id: str = Path(..., min_length=1, max_length=150, pattern=r"^[\w-]+$"),
):
    payload = get_job_status(job_id)
    if payload.get("status") in ACTIVE_JOB_STATUSES:
        response.headers["Retry-After"] = str(config.JOB_STATUS_RETRY_AFTER_SECONDS)
    return payload


@router.get("/transcript/{filename}")
def get_transcript(
    response: Response,
    if_none_match: str | None = Header(default=None, alias="If-None-Match"),
    filename: str = Path(
        ...,
        min_length=6,
        max_length=200,
        pattern=r"^[\w-]+\.txt$",
    ),
):
    payload = get_transcript_content(BASE_DIR, filename)

    # Do not generate an ETag for error responses.
    if "error" in payload:
        return payload

    content = payload["content"]
    etag = f'"{hashlib.sha256(content.encode("utf-8")).hexdigest()}"'

    response.headers["ETag"] = etag

    if if_none_match:
        validators = [value.strip() for value in if_none_match.split(",")]

        # GET requests use weak comparison for If-None-Match.
        matches = any(
            validator == "*" or validator.removeprefix("W/") == etag for validator in validators
        )

        if matches:
            return Response(
                status_code=304,
                headers={"ETag": etag},
            )

    return payload
