import logging
from typing import AsyncIterator

import anthropic

from config import settings
from providers.base import LLMProvider

logger = logging.getLogger(__name__)


class AnthropicProvider(LLMProvider):
    """LLM provider backed by Anthropic's Claude API."""

    def __init__(self) -> None:
        self._client = anthropic.AsyncAnthropic(
            api_key=settings.anthropic_api_key or None
        )

    @property
    def name(self) -> str:
        return "anthropic"

    @property
    def default_model(self) -> str:
        return "claude-3-5-sonnet-20241022"

    def _convert_messages(
        self, messages: list[dict]
    ) -> tuple[str | None, list[dict]]:
        """
        Separate the optional system prompt from the message list.
        Anthropic's API expects system as a top-level string and messages
        as user/assistant alternating turns.
        """
        system: str | None = None
        anthropic_messages: list[dict] = []
        for msg in messages:
            role = msg.get("role", "user")
            content = msg.get("content", "")
            if role == "system":
                if system is None:
                    system = content
                else:
                    system += "\n" + content
            else:
                anthropic_messages.append({"role": role, "content": content})
        return system, anthropic_messages

    async def stream(
        self, messages: list[dict], model: str, **kwargs
    ) -> AsyncIterator[str]:
        """
        Stream tokens from Anthropic.

        Usage stats are surfaced as a sentinel at the end:
        "__usage__:{input_tokens}:{output_tokens}"
        """
        system, anthropic_messages = self._convert_messages(messages)
        max_tokens: int = kwargs.pop("max_tokens", 8192)
        input_tokens: int = 0
        output_tokens: int = 0

        try:
            async with self._client.messages.stream(
                model=model,
                messages=anthropic_messages,  # type: ignore[arg-type]
                system=system or anthropic.NOT_GIVEN,
                max_tokens=max_tokens,
                **kwargs,
            ) as stream:
                async for text in stream.text_stream:
                    yield text

                # Capture final usage from the completed message
                final_message = await stream.get_final_message()
                if final_message.usage:
                    input_tokens = final_message.usage.input_tokens or 0
                    output_tokens = final_message.usage.output_tokens or 0

        except anthropic.AuthenticationError as exc:
            logger.error("Anthropic auth error: %s", exc)
            raise RuntimeError(f"Anthropic authentication failed: {exc}") from exc
        except anthropic.RateLimitError as exc:
            logger.warning("Anthropic rate limit: %s", exc)
            raise RuntimeError(f"Anthropic rate limit exceeded: {exc}") from exc
        except anthropic.OverloadedError as exc:
            logger.warning("Anthropic overloaded: %s", exc)
            raise RuntimeError(f"Anthropic API overloaded, please retry: {exc}") from exc
        except anthropic.APIStatusError as exc:
            logger.error("Anthropic API error %s: %s", exc.status_code, exc)
            raise RuntimeError(f"Anthropic API error {exc.status_code}: {exc}") from exc

        yield f"__usage__:{input_tokens}:{output_tokens}"

    async def complete(
        self, messages: list[dict], model: str, **kwargs
    ) -> dict:
        """Non-streaming completion returning content + usage stats."""
        system, anthropic_messages = self._convert_messages(messages)
        max_tokens: int = kwargs.pop("max_tokens", 8192)

        try:
            response = await self._client.messages.create(
                model=model,
                messages=anthropic_messages,  # type: ignore[arg-type]
                system=system or anthropic.NOT_GIVEN,
                max_tokens=max_tokens,
                **kwargs,
            )
        except anthropic.AuthenticationError as exc:
            raise RuntimeError(f"Anthropic authentication failed: {exc}") from exc
        except anthropic.RateLimitError as exc:
            raise RuntimeError(f"Anthropic rate limit exceeded: {exc}") from exc
        except anthropic.OverloadedError as exc:
            raise RuntimeError(f"Anthropic API overloaded: {exc}") from exc
        except anthropic.APIStatusError as exc:
            raise RuntimeError(f"Anthropic API error {exc.status_code}: {exc}") from exc

        content = ""
        for block in response.content:
            if hasattr(block, "text"):
                content += block.text

        return {
            "content": content,
            "input_tokens": response.usage.input_tokens if response.usage else 0,
            "output_tokens": response.usage.output_tokens if response.usage else 0,
            "model": response.model,
            "provider": self.name,
        }
