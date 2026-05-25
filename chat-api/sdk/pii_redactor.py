"""
PII redaction using Microsoft Presidio.

Falls back to a no-op if presidio is not installed, so the service still
runs in lightweight environments (e.g., local dev without spacy model).
"""
import logging
from typing import Optional

logger = logging.getLogger(__name__)

# Entities to detect and anonymize
_ENTITIES = [
    "EMAIL_ADDRESS",
    "PHONE_NUMBER",
    "CREDIT_CARD",
    "US_SSN",
    "PERSON",
    "IP_ADDRESS",
    "DATE_TIME",
    "LOCATION",
]

_analyzer: Optional[object] = None
_anonymizer: Optional[object] = None
_presidio_available: bool = False


def _init_presidio() -> None:
    """Lazy-initialize Presidio engines once."""
    global _analyzer, _anonymizer, _presidio_available

    if _presidio_available or _analyzer is not None:
        return

    try:
        from presidio_analyzer import AnalyzerEngine
        from presidio_anonymizer import AnonymizerEngine

        _analyzer = AnalyzerEngine()
        _anonymizer = AnonymizerEngine()
        _presidio_available = True
        logger.info("Presidio PII redaction initialized successfully.")
    except ImportError:
        logger.warning(
            "presidio_analyzer / presidio_anonymizer not installed. "
            "PII redaction is disabled."
        )
        _presidio_available = False
    except Exception as exc:
        logger.warning("Failed to initialize Presidio: %s. PII redaction disabled.", exc)
        _presidio_available = False


def redact(text: str, language: str = "en") -> str:
    """
    Detect and anonymize PII entities in the given text.

    Returns the anonymized string if Presidio is available, otherwise
    returns the original text unchanged.

    Args:
        text: Input text that may contain PII.
        language: Language code for analysis (default: 'en').

    Returns:
        Anonymized text with PII replaced by entity-type labels,
        e.g. "<EMAIL_ADDRESS>".
    """
    if not text:
        return text

    _init_presidio()

    if not _presidio_available or _analyzer is None or _anonymizer is None:
        return text

    try:
        from presidio_analyzer import AnalyzerEngine
        from presidio_anonymizer import AnonymizerEngine

        analyzer: AnalyzerEngine = _analyzer  # type: ignore[assignment]
        anonymizer: AnonymizerEngine = _anonymizer  # type: ignore[assignment]

        results = analyzer.analyze(
            text=text,
            entities=_ENTITIES,
            language=language,
        )

        if not results:
            return text

        anonymized = anonymizer.anonymize(text=text, analyzer_results=results)
        return anonymized.text

    except Exception as exc:
        logger.warning("PII redaction failed: %s — returning original text.", exc)
        return text


async def redact_async(text: str, language: str = "en") -> str:
    """
    Asynchronously detect and anonymize PII entities in the given text
    using asyncio.to_thread to avoid blocking the event loop.
    """
    import asyncio
    return await asyncio.to_thread(redact, text, language)
