import asyncio
import logging
from typing import AsyncIterator

from openai import AsyncOpenAI, AuthenticationError, RateLimitError, BadRequestError, APIStatusError

from config import settings
from providers.base import LLMProvider

logger = logging.getLogger(__name__)


class OpenAIProvider(LLMProvider):
    """LLM provider backed by OpenAI's Chat Completions API."""

    def __init__(self) -> None:
        self._client = AsyncOpenAI(api_key=settings.openai_api_key or None)

    @property
    def name(self) -> str:
        return "openai"

    @property
    def default_model(self) -> str:
        return "gpt-4.1"

    async def stream(
        self, messages: list[dict], model: str, **kwargs
    ) -> AsyncIterator[str]:
        """
        Stream tokens from OpenAI.

        Yields individual token strings. Raises RuntimeError on terminal errors
        (auth, rate-limit, context-length) with a user-friendly message attached.

        Usage stats are surfaced as a special sentinel string at the end:
        "__usage__:{input_tokens}:{output_tokens}" — callers can detect and strip it.
        """
        input_tokens: int = 0
        output_tokens: int = 0

        if settings.openai_api_key and settings.openai_api_key.startswith("sk-mock-"):
            user_msg = messages[-1]["content"] if messages else ""
            response_text = f"Mock response: I received your message '{user_msg}'. The logging, ingestion, and metric tracking pipeline is fully operational!"
            input_tokens = len(user_msg.split()) + 5
            output_tokens = len(response_text.split())
            
            # Stream words with a small delay to simulate generation
            words = response_text.split(" ")
            for i, word in enumerate(words):
                yield word + (" " if i < len(words) - 1 else "")
                await asyncio.sleep(0.05)
                
            yield f"__usage__:{input_tokens}:{output_tokens}"
            return

        try:
            stream = await self._client.chat.completions.create(
                model=model,
                messages=messages,  # type: ignore[arg-type]
                stream=True,
                stream_options={"include_usage": True},
                **kwargs,
            )
            async for event in stream:
                for choice in event.choices:
                    delta_text = (
                        choice.delta.content if choice.delta.content else ""
                    )
                    if delta_text:
                        yield delta_text

                # Capture usage from the final chunk
                if event.usage:
                    input_tokens = event.usage.prompt_tokens or 0
                    output_tokens = event.usage.completion_tokens or 0

        except AuthenticationError as exc:
            logger.error("OpenAI auth error: %s", exc)
            raise RuntimeError(f"OpenAI authentication failed: {exc}") from exc
        except RateLimitError as exc:
            logger.warning("OpenAI rate limit: %s", exc)
            raise RuntimeError(f"OpenAI rate limit exceeded: {exc}") from exc
        except BadRequestError as exc:
            # context_length_exceeded lives here
            logger.warning("OpenAI bad request: %s", exc)
            raise RuntimeError(f"OpenAI bad request (possibly context length): {exc}") from exc
        except APIStatusError as exc:
            logger.error("OpenAI API error %s: %s", exc.status_code, exc)
            raise RuntimeError(f"OpenAI API error {exc.status_code}: {exc}") from exc

        # Emit usage sentinel so the logger can capture it without breaking the stream
        yield f"__usage__:{input_tokens}:{output_tokens}"

    async def complete(
        self, messages: list[dict], model: str, **kwargs
    ) -> dict:
        """Non-streaming completion returning content + usage stats."""
        if settings.openai_api_key and settings.openai_api_key.startswith("sk-mock-"):
            user_msg = messages[-1]["content"] if messages else ""
            content = f"Mock response: I received your message '{user_msg}'."
            return {
                "content": content,
                "input_tokens": len(user_msg.split()) + 5,
                "output_tokens": len(content.split()),
                "model": model,
                "provider": self.name,
            }

        try:
            response = await self._client.chat.completions.create(
                model=model,
                messages=messages,  # type: ignore[arg-type]
                stream=False,
                **kwargs,
            )
        except AuthenticationError as exc:
            raise RuntimeError(f"OpenAI authentication failed: {exc}") from exc
        except RateLimitError as exc:
            raise RuntimeError(f"OpenAI rate limit exceeded: {exc}") from exc
        except BadRequestError as exc:
            raise RuntimeError(f"OpenAI bad request: {exc}") from exc
        except APIStatusError as exc:
            raise RuntimeError(f"OpenAI API error {exc.status_code}: {exc}") from exc

        choice = response.choices[0]
        usage = response.usage
        return {
            "content": choice.message.content or "",
            "input_tokens": usage.prompt_tokens if usage else 0,
            "output_tokens": usage.completion_tokens if usage else 0,
            "model": response.model,
            "provider": self.name,
        }
