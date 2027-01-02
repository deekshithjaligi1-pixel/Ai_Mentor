"""Streaming adapters for the assistant and syllabus endpoints."""

import time

from google.genai import types

from backend.config import (
    CHAT_TIMEOUT_MS,
    GEMINI_API_KEY,
    GEMINI_CHAT_MODEL,
    GROQ_API_KEY,
    GROQ_ENABLED,
    GROQ_MODEL,
    LLM_TIMEOUT_SECONDS,
)
from backend.schemas.lessons import SyllabusResponse
from backend.services.assistant_service import (
    MESSAGES,
    OUT_OF_SCOPE_MARKER,
    NOT_IN_LESSON_MARKER,
    classify_error,
    clean_grounded_reply,
    prepare_assistant_prompt,
)
from backend.services.providers.base import extract_json, serialize_user_data, syllabus_prompt
from backend.services.providers.gemini_provider import get_gemini_client
from backend.services.providers.groq_provider import generate_groq_chat_content
from backend.services.providers import manager
from backend.services.streaming import event
from backend.utils.logging_utils import log_event


def gemini_stream(
    instruction,
    contents,
    *,
    json_mode=False,
    model=None,
    timeout: float = LLM_TIMEOUT_SECONDS,
):
    client = get_gemini_client()
    if client is None:
        raise RuntimeError("Gemini is not configured")
    options = {
        "system_instruction": instruction,
        "http_options": types.HttpOptions(timeout=int(timeout * 1000)),
    }
    if json_mode:
        options["response_mime_type"] = "application/json"
    return client.models.generate_content_stream(
        model=model or manager.gemini_provider.model_name,
        contents=contents,
        config=types.GenerateContentConfig(**options),
    )


class ReplyDeltas:
    """Hold possible control lines until they can be classified."""

    prefixes = (
        "ROUTE:",
        "SYSTEM INSTRUCTION:",
        "SYSTEM INSTRUCTIONS:",
        "INTERNAL INSTRUCTION:",
        "INTERNAL INSTRUCTIONS:",
        "INTERNAL RESPONSE:",
        "SUPPLIED USER CONTEXT:",
        "LANGUAGE:",
    )

    def __init__(self, lesson_grounded=False):
        self.pending = ""
        self.line_open = False
        self.hidden = False
        self.first = True
        self.lesson_grounded = lesson_grounded

    def feed(self, text):
        output = []
        for char in text:
            if self.hidden:
                if char == "\n":
                    self.hidden = False
                    self.line_open = False
                continue
            if self.line_open:
                output.append(char)
                if char == "\n":
                    self.line_open = False
                continue
            self.pending += char
            candidate = self.pending.lstrip().upper()
            if self.first and self.lesson_grounded:
                if NOT_IN_LESSON_MARKER.startswith(candidate):
                    continue
                if candidate.startswith(NOT_IN_LESSON_MARKER):
                    self.pending = ""
                    self.first = False
                    continue
            if self.first and OUT_OF_SCOPE_MARKER.startswith(candidate):
                continue
            if self.first and candidate.startswith(OUT_OF_SCOPE_MARKER):
                self.hidden = True
                self.pending = ""
                continue
            if any(candidate.startswith(prefix) for prefix in self.prefixes):
                self.hidden = True
                self.pending = ""
                continue
            if any(prefix.startswith(candidate) for prefix in self.prefixes):
                continue
            output.append(self.pending)
            self.pending = ""
            self.line_open = char != "\n"
            self.first = False
        return "".join(output)

    def finish(self):
        if self.first and OUT_OF_SCOPE_MARKER.startswith(self.pending.lstrip().upper()):
            return ""
        if (
            self.first
            and self.lesson_grounded
            and NOT_IN_LESSON_MARKER.startswith(self.pending.lstrip().upper())
        ):
            return ""
        return self.pending


def assistant_events(data):
    gemini_configured = bool(GEMINI_API_KEY and GEMINI_API_KEY != "your_gemini_api_key")
    groq_configured = bool(GROQ_ENABLED and GROQ_API_KEY and GROQ_API_KEY != "your_groq_api_key")
    if not gemini_configured and not groq_configured:
        yield event("error", {"category": "config"})
        return

    instruction, contents = prepare_assistant_prompt(data)
    instruction += "\nPut any ROUTE directive on its own final line."
    deltas = ReplyDeltas(data.lessonContext is not None)
    parts = []
    deadline = time.monotonic() + CHAT_TIMEOUT_MS / 1000
    if gemini_configured:
        started = time.monotonic()
        remaining = max(0.001, deadline - started)
        gemini_timeout = max(
            0.001,
            remaining / (2 if groq_configured else 1),
        )
        try:
            for chunk in gemini_stream(
                instruction,
                contents,
                model=GEMINI_CHAT_MODEL,
                timeout=gemini_timeout,
            ):
                reasons = [
                    str(getattr(candidate, "finish_reason", None)).split(".")[-1]
                    for candidate in (getattr(chunk, "candidates", None) or [])
                ]
                if any(
                    reason in {"SAFETY", "RECITATION", "BLOCKLIST", "PROHIBITED_CONTENT"}
                    for reason in reasons
                ):
                    yield event("error", {"category": "moderated"})
                    return
                text = getattr(chunk, "text", None) or ""
                parts.append(text)
                delta = deltas.feed(text)
                if delta:
                    yield event("delta", {"text": delta})

            raw = "".join(parts)
            if raw.lstrip().startswith(OUT_OF_SCOPE_MARKER):
                yield event(
                    "done",
                    {
                        "reply": MESSAGES["out_of_scope"],
                        "route": None,
                        "refused": True,
                    },
                )
                return
            reply, route, not_in_lesson = clean_grounded_reply(raw)
            if not reply:
                raise ValueError("Gemini returned an empty assistant response")
            tail = deltas.finish()
            if tail:
                yield event("delta", {"text": tail})
            log_event(
                "INFO",
                "Assistant provider response generated",
                provider="gemini",
                model=GEMINI_CHAT_MODEL,
                latency_ms=round((time.monotonic() - started) * 1000),
            )
            yield event(
                "done",
                {
                    "reply": reply,
                    "route": route,
                    "refused": False,
                    **({"notInLesson": True} if not_in_lesson else {}),
                },
            )
            return
        except Exception as error:
            category = (
                "malformed_response" if isinstance(error, ValueError) else classify_error(error)
            )
            log_event(
                "WARN",
                "Assistant provider request failed",
                provider="gemini",
                model=GEMINI_CHAT_MODEL,
                latency_ms=round((time.monotonic() - started) * 1000),
                error=category,
            )
            if not groq_configured:
                yield event("error", {"category": category})
                return
            if parts:
                yield event("reset", {})

    started = time.monotonic()
    remaining = deadline - started
    if remaining <= 0:
        yield event("error", {"category": "unavailable"})
        return
    try:
        response = generate_groq_chat_content(
            system_instruction=instruction,
            contents=contents,
            model=GROQ_MODEL,
            timeout=remaining,
        )
        raw = response.choices[0].message.content
        if not isinstance(raw, str) or not raw.strip():
            raise ValueError("Groq returned an empty assistant response")
        if raw.lstrip().startswith(OUT_OF_SCOPE_MARKER):
            yield event(
                "done",
                {
                    "reply": MESSAGES["out_of_scope"],
                    "route": None,
                    "refused": True,
                },
            )
            return
        reply, route, not_in_lesson = clean_grounded_reply(raw)
        if not reply:
            raise ValueError("Groq returned an empty assistant response")
        log_event(
            "INFO",
            "Assistant provider response generated",
            provider="groq",
            model=GROQ_MODEL,
            latency_ms=round((time.monotonic() - started) * 1000),
        )
        yield event("delta", {"text": reply})
        yield event(
            "done",
            {
                "reply": reply,
                "route": route,
                "refused": False,
                **({"notInLesson": True} if not_in_lesson else {}),
            },
        )
    except Exception as error:
        category = "malformed_response" if isinstance(error, ValueError) else classify_error(error)
        log_event(
            "WARN",
            "Assistant provider request failed",
            provider="groq",
            model=GROQ_MODEL,
            latency_ms=round((time.monotonic() - started) * 1000),
            error=category,
        )
        yield event("error", {"category": "unavailable"})


def syllabus_events(data):
    instruction, user_data = syllabus_prompt(data)
    emitted = False
    try:
        parts = []
        for chunk in gemini_stream(instruction, serialize_user_data(user_data), json_mode=True):
            text = getattr(chunk, "text", None) or ""
            if text:
                parts.append(text)
                emitted = True
                yield event("delta", {"text": text})
        result = SyllabusResponse.model_validate(extract_json("".join(parts))).model_dump()
    except Exception:
        # A fallback starts a new response; discard any incomplete JSON preview.
        if emitted:
            yield event("reset", {})
        try:
            result = manager.groq_provider.generate_syllabus(data)
        except Exception:
            yield event("error", {"category": "unavailable"})
            return
    yield event("done", {"data": result})
