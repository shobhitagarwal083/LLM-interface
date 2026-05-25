from providers.base import LLMProvider

_PROVIDER_CACHE: dict[str, LLMProvider] = {}


def get_provider(name: str) -> LLMProvider:
    """
    Factory function that returns a cached LLMProvider instance by name.

    Supported names: 'openai', 'anthropic', 'gemini', 'openrouter'
    Raises ValueError for unknown providers.
    """
    name = name.lower().strip()

    # Map synonyms to standard keys
    cache_key = name
    if name in ("anthropic", "claude"):
        cache_key = "anthropic"
    elif name in ("gemini", "google"):
        cache_key = "gemini"

    if cache_key in _PROVIDER_CACHE:
        return _PROVIDER_CACHE[cache_key]

    if cache_key == "openai":
        from providers.openai_provider import OpenAIProvider
        provider = OpenAIProvider()
    elif cache_key == "anthropic":
        from providers.anthropic_provider import AnthropicProvider
        provider = AnthropicProvider()
    elif cache_key == "gemini":
        from providers.gemini_provider import GeminiProvider
        provider = GeminiProvider()
    elif cache_key == "openrouter":
        from providers.openrouter_provider import OpenRouterProvider
        provider = OpenRouterProvider()
    else:
        raise ValueError(
            f"Unknown LLM provider: '{name}'. "
            "Supported providers: 'openai', 'anthropic', 'gemini', 'openrouter'."
        )

    _PROVIDER_CACHE[cache_key] = provider
    return provider


__all__ = ["LLMProvider", "get_provider"]
