from providers.base import LLMProvider


def get_provider(name: str) -> LLMProvider:
    """
    Factory function that returns an LLMProvider instance by name.

    Supported names: 'openai', 'anthropic', 'gemini'
    Raises ValueError for unknown providers.
    """
    name = name.lower().strip()

    if name == "openai":
        from providers.openai_provider import OpenAIProvider
        return OpenAIProvider()

    if name in ("anthropic", "claude"):
        from providers.anthropic_provider import AnthropicProvider
        return AnthropicProvider()

    if name in ("gemini", "google"):
        from providers.gemini_provider import GeminiProvider
        return GeminiProvider()

    raise ValueError(
        f"Unknown LLM provider: '{name}'. "
        "Supported providers: 'openai', 'anthropic', 'gemini'."
    )


__all__ = ["LLMProvider", "get_provider"]
