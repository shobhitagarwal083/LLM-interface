import logging
from typing import AsyncIterator

import google.generativeai as genai
from google.api_core.exceptions import (
    GoogleAPICallError,
    PermissionDenied,
    ResourceExhausted,
    Unauthenticated,
)

from config import settings
from providers.base import LLMProvider

logger = logging.getLogger(__name__)

# Maps from OpenAI-style roles to Gemini roles
_ROLE_MAP = {
    "user": "user",
    "assistant": "model",
    "system": "user",  # Gemini uses system_instruction at config level
}


class GeminiProvider(LLMProvider):
    """LLM provider backed by Google Gemini (google-generativeai)."""

    def __init__(self) -> None:
        genai.configure(api_key=settings.google_api_key or None)

    @property
    def name(self) -> str:
        return "gemini"

    @property
    def default_model(self) -> str:
        return "gemini-1.5-pro"

    def _build_client(
        self, model: str, system_instruction: str | None
    ) -> genai.GenerativeModel:
        return genai.GenerativeModel(
            model_name=model,
            system_instruction=system_instruction,
        )

    def _extract_system_and_history(
        self, messages: list[dict]
    ) -> tuple[str | None, list[dict]]:
        """
        Pull out any system message and build Gemini-compatible history.
        Gemini wants history as list of {"role": "user"/"model", "parts": [text]}.
        """
        system: str | None = None
        history: list[dict] = []
        for msg in messages:
            role = msg.get("role", "user")
            content = msg.get("content", "")
            if role == "system":
                if system is None:
                    system = content
                else:
                    system += "\n" + content
            else:
                history.append(
                    {"role": _ROLE_MAP.get(role, "user"), "parts": [content]}
                )
        return system, history

    async def stream(
        self, messages: list[dict], model: str, **kwargs
    ) -> AsyncIterator[str]:
        """
        Stream tokens from Gemini.

        Usage sentinel: "__usage__:{input_tokens}:{output_tokens}"
        """
        system, history = self._extract_system_and_history(messages)
        client = self._build_client(model, system)

        # The last user message drives the current turn; previous turns are history
        if not history:
            raise RuntimeError("No messages provided to Gemini provider.")

        current_content = history[-1]["parts"][0] if history[-1]["parts"] else ""
        chat_history = history[:-1]  # everything before the current turn

        input_tokens: int = 0
        output_tokens: int = 0

        try:
            chat = client.start_chat(history=chat_history)
            response = await chat.send_message_async(
                current_content, stream=True, **kwargs
            )
            async for chunk in response:
                text = chunk.text
                if text:
                    yield text

            # Usage is available on the resolved response after iteration
            await response.resolve()
            usage = response.usage_metadata
            if usage:
                input_tokens = usage.prompt_token_count or 0
                output_tokens = usage.candidates_token_count or 0

        except Unauthenticated as exc:
            logger.error("Gemini auth error: %s", exc)
            raise RuntimeError(f"Gemini authentication failed: {exc}") from exc
        except PermissionDenied as exc:
            logger.error("Gemini permission denied: %s", exc)
            raise RuntimeError(f"Gemini permission denied: {exc}") from exc
        except ResourceExhausted as exc:
            logger.warning("Gemini quota exceeded: %s", exc)
            raise RuntimeError(f"Gemini quota exceeded: {exc}") from exc
        except GoogleAPICallError as exc:
            logger.error("Gemini API error: %s", exc)
            raise RuntimeError(f"Gemini API error: {exc}") from exc

        yield f"__usage__:{input_tokens}:{output_tokens}"

    async def complete(
        self, messages: list[dict], model: str, **kwargs
    ) -> dict:
        """Non-streaming completion."""
        system, history = self._extract_system_and_history(messages)
        client = self._build_client(model, system)

        if not history:
            raise RuntimeError("No messages provided to Gemini provider.")

        current_content = history[-1]["parts"][0] if history[-1]["parts"] else ""
        chat_history = history[:-1]

        try:
            chat = client.start_chat(history=chat_history)
            response = await chat.send_message_async(
                current_content, stream=False, **kwargs
            )
        except Unauthenticated as exc:
            raise RuntimeError(f"Gemini authentication failed: {exc}") from exc
        except PermissionDenied as exc:
            raise RuntimeError(f"Gemini permission denied: {exc}") from exc
        except ResourceExhausted as exc:
            raise RuntimeError(f"Gemini quota exceeded: {exc}") from exc
        except GoogleAPICallError as exc:
            raise RuntimeError(f"Gemini API error: {exc}") from exc

        text = response.text or ""
        usage = response.usage_metadata
        return {
            "content": text,
            "input_tokens": usage.prompt_token_count if usage else 0,
            "output_tokens": usage.candidates_token_count if usage else 0,
            "model": model,
            "provider": self.name,
        }
