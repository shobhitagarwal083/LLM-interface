from abc import ABC, abstractmethod
from typing import AsyncIterator


class LLMProvider(ABC):
    """Abstract base class that all LLM provider implementations must extend."""

    @abstractmethod
    async def stream(
        self, messages: list[dict], model: str, **kwargs
    ) -> AsyncIterator[str]:
        """
        Stream tokens from the LLM provider.

        Args:
            messages: OpenAI-style message list [{"role": "...", "content": "..."}]
            model: Model identifier (provider-specific)
            **kwargs: Extra parameters forwarded to the provider API

        Yields:
            str: Individual token/chunk strings
        """
        ...

    @abstractmethod
    async def complete(
        self, messages: list[dict], model: str, **kwargs
    ) -> dict:
        """
        Get a non-streaming completion from the LLM provider.

        Args:
            messages: OpenAI-style message list
            model: Model identifier
            **kwargs: Extra parameters forwarded to the provider API

        Returns:
            dict with keys: content (str), input_tokens (int), output_tokens (int),
                            model (str), provider (str)
        """
        ...

    @property
    @abstractmethod
    def name(self) -> str:
        """Canonical provider name, e.g. 'openai', 'anthropic', 'gemini'."""
        ...

    @property
    @abstractmethod
    def default_model(self) -> str:
        """Default model to use when none is specified."""
        ...
