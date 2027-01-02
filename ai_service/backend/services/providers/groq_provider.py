from __future__ import annotations

import sys
from typing import Any

from groq import Groq

from backend.config import (
    GROQ_API_KEY,
    GROQ_ENABLED,
    GROQ_EXPLAIN_MODEL,
    GROQ_MODEL,
    LLM_TIMEOUT_SECONDS,
)
from backend.services.providers.base import BaseAIProvider, serialize_user_data


GROQ_DEFAULT_TEMPERATURE = 0.7
GROQ_DEFAULT_MAX_TOKENS = 2000

groq_client = (
    Groq(
        api_key=GROQ_API_KEY,
        timeout=LLM_TIMEOUT_SECONDS,
    )
    if GROQ_ENABLED
    else None
)


def get_groq_client():
    """Retrieve groq_client, respecting test monkeypatching/patching on api module."""
    api_mod = sys.modules.get("api") or sys.modules.get("backend.api")
    if api_mod is not None and hasattr(api_mod, "groq_client"):
        return getattr(api_mod, "groq_client")
    return groq_client


def generate_groq_content(
    system_instruction: str,
    user_data: dict[str, Any],
    json_mode: bool = False,
    **kwargs: Any,
) -> Any:
    """Generate content with Groq and return the SDK response."""
    client = get_groq_client()
    if client is None:
        raise RuntimeError("Groq client is not configured.")

    temperature = kwargs.get("temperature")
    request_kwargs: dict[str, Any] = {
        "model": kwargs.get("model") or GROQ_MODEL,
        "messages": [
            {"role": "system", "content": system_instruction},
            {"role": "user", "content": serialize_user_data(user_data)},
        ],
        "temperature": (GROQ_DEFAULT_TEMPERATURE if temperature is None else temperature),
        "max_tokens": kwargs.get("max_tokens") or GROQ_DEFAULT_MAX_TOKENS,
        "timeout": kwargs.get("timeout") or LLM_TIMEOUT_SECONDS,
    }
    if json_mode:
        request_kwargs["response_format"] = {"type": "json_object"}

    return client.chat.completions.create(**request_kwargs)


def generate_groq_chat_content(
    system_instruction: str,
    contents: list[dict[str, Any]],
    model: str = GROQ_MODEL,
    timeout: float = LLM_TIMEOUT_SECONDS,
):
    """Generate a chat response with Groq using structured conversation history."""
    client = get_groq_client()
    if client is None:
        raise RuntimeError("Groq client is not configured.")

    messages = [{"role": "system", "content": system_instruction}]
    for turn in contents:
        role = "assistant" if turn["role"] == "model" else turn["role"]
        content = "\n".join(part["text"] for part in turn.get("parts", []))
        messages.append({"role": role, "content": content})

    return client.chat.completions.create(
        model=model,
        messages=messages,
        timeout=timeout,
    )


class GroqProvider(BaseAIProvider):
    """Fallback AI provider implementation utilizing Groq."""

    @property
    def provider_name(self) -> str:
        return "groq"

    @property
    def model_name(self) -> str:
        return GROQ_MODEL

    @property
    def code_model_name(self) -> str:
        return GROQ_EXPLAIN_MODEL

    def _generate_raw_completion(
        self,
        system_instruction: str,
        user_data: dict[str, Any],
        **kwargs: Any,
    ) -> str:
        """Call Groq chat completions and return the raw message content."""
        response = generate_groq_content(
            system_instruction,
            user_data,
            **kwargs,
        )
        return response.choices[0].message.content or ""
