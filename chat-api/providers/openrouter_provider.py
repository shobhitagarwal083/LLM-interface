import asyncio
import logging
from typing import AsyncIterator

from openai import AsyncOpenAI, AuthenticationError, RateLimitError, BadRequestError, APIStatusError

from config import settings
from providers.base import LLMProvider

logger = logging.getLogger(__name__)


class OpenRouterProvider(LLMProvider):
    """LLM provider backed by OpenRouter (using OpenAI SDK)."""

    def __init__(self) -> None:
        self._client = AsyncOpenAI(
            api_key=settings.openrouter_api_key or "mock",
            base_url="https://openrouter.ai/api/v1"
        )

    @property
    def name(self) -> str:
        return "openrouter"

    @property
    def default_model(self) -> str:
        return "meta-llama/llama-3-8b-instruct:free"

    async def stream(
        self, messages: list[dict], model: str, **kwargs
    ) -> AsyncIterator[str]:
        """
        Stream tokens from OpenRouter.
        """
        input_tokens: int = 0
        output_tokens: int = 0

        if settings.openrouter_api_key and settings.openrouter_api_key.startswith("sk-mock-"):
            user_msg = messages[-1]["content"] if messages else ""
            response_text = f"Mock response from OpenRouter: '{user_msg}'."
            input_tokens = len(user_msg.split()) + 5
            output_tokens = len(response_text.split())
            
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

                if event.usage:
                    input_tokens = event.usage.prompt_tokens or 0
                    output_tokens = event.usage.completion_tokens or 0

        except AuthenticationError as exc:
            logger.error("OpenRouter auth error: %s", exc)
            raise RuntimeError(f"OpenRouter authentication failed: {exc}") from exc
        except RateLimitError as exc:
            logger.warning("OpenRouter rate limit: %s", exc)
            raise RuntimeError(f"OpenRouter rate limit exceeded: {exc}") from exc
        except BadRequestError as exc:
            logger.warning("OpenRouter bad request: %s", exc)
            raise RuntimeError(f"OpenRouter bad request: {exc}") from exc
        except APIStatusError as exc:
            logger.error("OpenRouter API error %s: %s", exc.status_code, exc)
            raise RuntimeError(f"OpenRouter API error {exc.status_code}: {exc}") from exc

        yield f"__usage__:{input_tokens}:{output_tokens}"

    async def complete(
        self, messages: list[dict], model: str, **kwargs
    ) -> dict:
        """Non-streaming completion returning content + usage stats."""
        if settings.openrouter_api_key and settings.openrouter_api_key.startswith("sk-mock-"):
            user_msg = messages[-1]["content"] if messages else ""
            content = f"Mock response from OpenRouter: I received your message '{user_msg}'."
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
            raise RuntimeError(f"OpenRouter authentication failed: {exc}") from exc
        except RateLimitError as exc:
            raise RuntimeError(f"OpenRouter rate limit exceeded: {exc}") from exc
        except BadRequestError as exc:
            raise RuntimeError(f"OpenRouter bad request: {exc}") from exc
        except APIStatusError as exc:
            raise RuntimeError(f"OpenRouter API error {exc.status_code}: {exc}") from exc

        choice = response.choices[0]
        usage = response.usage
        return {
            "content": choice.message.content or "",
            "input_tokens": usage.prompt_tokens if usage else 0,
            "output_tokens": usage.completion_tokens if usage else 0,
            "model": response.model,
            "provider": self.name,
        }
