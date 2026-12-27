"""Liveness and readiness probes for the AI service.

GET /health/live  always answers 200 while the process is up. It is ``async`` and does
no work, so it still answers when the worker thread pool is busy with lesson jobs.

GET /health/ready answers 200 only when the service can really generate a lesson:
FFmpeg is installed, the Gemini key is set, the default stock video exists and the
outputs folder is writable. Otherwise it answers 503 and lists what is wrong.
Optional integrations (Groq, Cloudinary, D-ID) are reported as enabled or disabled
but never make the service not ready.

Responses contain only booleans and fixed messages: no keys and no file system paths.
"""

from __future__ import annotations

import os
import shutil
from pathlib import Path

from fastapi import APIRouter
from fastapi.responses import JSONResponse

from backend import config

router = APIRouter(tags=["health"])

# .../ai_service/backend/api/v1/endpoints/health.py
_BACKEND_DIR = Path(__file__).resolve().parents[3]
_SERVICE_DIR = _BACKEND_DIR.parent

# Same locations the lesson pipeline uses: <service>/outputs and backend/input/modi.mp4
DEFAULT_INPUT_VIDEO = _BACKEND_DIR / "input" / "modi.mp4"
OUTPUT_DIR = _SERVICE_DIR / "outputs"

CHECK_FAILURES = {
    "ffmpeg": "FFmpeg is not available",
    "gemini_api_key": "GEMINI_API_KEY is not configured",
    "default_input_video": "Default input video input/modi.mp4 is missing",
    "outputs_writable": "outputs folder is missing or not writable",
}


def _ffmpeg_available() -> bool:
    return shutil.which("ffmpeg") is not None


def _gemini_key_present() -> bool:
    return bool(str(config.GEMINI_API_KEY or "").strip())


def _default_video_present() -> bool:
    return DEFAULT_INPUT_VIDEO.is_file()


def _can_write(path: Path) -> bool:
    return os.access(path, os.W_OK | os.X_OK)


def _outputs_writable() -> bool:
    return OUTPUT_DIR.is_dir() and _can_write(OUTPUT_DIR)


def _integrations() -> dict[str, str]:
    def state(enabled: object) -> str:
        return "enabled" if enabled else "disabled"

    return {
        "groq": state(getattr(config, "GROQ_ENABLED", False)),
        "cloudinary": state(getattr(config, "CLOUDINARY_ENABLED", False)),
        "did": state(getattr(config, "DID_API_KEY", None)),
    }


@router.get("/health/live")
async def liveness() -> dict[str, str]:
    return {"status": "ok"}


@router.get("/health/ready")
def readiness():
    checks = {
        "ffmpeg": _ffmpeg_available(),
        "gemini_api_key": _gemini_key_present(),
        "default_input_video": _default_video_present(),
        "outputs_writable": _outputs_writable(),
    }
    reasons = [CHECK_FAILURES[name] for name, ok in checks.items() if not ok]

    body = {
        "status": "not_ready" if reasons else "ready",
        "checks": checks,
        "integrations": _integrations(),
    }
    if reasons:
        body["reasons"] = reasons
        return JSONResponse(status_code=503, content=body)
    return body
