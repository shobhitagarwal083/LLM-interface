"""
LLMLogger SDK — core observability wrapper for LLM provider calls.

Usage:
    async with LLMLogger() as llm_logger:
        async for token in llm_logger.call(provider, messages, model, session_id):
            yield token
"""
import asyncio
import json
import logging
import time
import uuid
from datetime import datetime, timezone
from typing import Any, AsyncIterator, Optional

from aiokafka import AIOKafkaProducer
from aiokafka.errors import KafkaConnectionError, KafkaError
from pydantic import BaseModel, Field

from config import settings
from providers.base import LLMProvider
from sdk.pii_redactor import redact_async

logger = logging.getLogger(__name__)

# How many characters of prompt/response to store as preview
_PREVIEW_MAX_CHARS = 500


class InferenceLog(BaseModel):
    """Schema for the structured log record sent to Kafka."""

    id: str = Field(default_factory=lambda: str(uuid.uuid4()))
    session_id: str
    message_id: Optional[str] = None
    provider: str
    model: str
    request_ts: str  # ISO-8601 UTC
    response_ts: Optional[str] = None
    ttfb_ms: Optional[float] = None
    total_latency_ms: Optional[float] = None
    input_tokens: int = 0
    output_tokens: int = 0
    total_tokens: int = 0
    status: str = "success"  # 'success' | 'error' | 'cancelled'
    error_type: Optional[str] = None
    error_message: Optional[str] = None
    http_status: Optional[int] = None
    input_preview: Optional[str] = None
    output_preview: Optional[str] = None
    raw_metadata: dict[str, Any] = Field(default_factory=dict)


class LLMLogger:
    """
    Async context manager that wraps LLM provider calls with:
      - TTFB / total latency measurement
      - Token usage capture
      - PII redaction on previews
      - Fire-and-forget Kafka publishing
    """

    # Shared producer across all instances (class-level singleton)
    _producer: Optional[AIOKafkaProducer] = None
    _producer_lock: Optional[asyncio.Lock] = None

    @classmethod
    def get_lock(cls) -> asyncio.Lock:
        if cls._producer_lock is None:
            cls._producer_lock = asyncio.Lock()
        return cls._producer_lock

    # ------------------------------------------------------------------ #
    #  Kafka producer lifecycle                                            #
    # ------------------------------------------------------------------ #

    @classmethod
    async def get_producer(cls) -> AIOKafkaProducer:
        """Return (or lazily create) the shared Kafka producer."""
        async with cls.get_lock():
            if cls._producer is None:
                producer = AIOKafkaProducer(
                    bootstrap_servers=settings.kafka_bootstrap_servers,
                    value_serializer=lambda v: json.dumps(v).encode("utf-8"),
                    acks="all",
                    enable_idempotence=True,
                    compression_type="gzip",
                    request_timeout_ms=5_000,
                    max_batch_size=65536,
                )
                await producer.start()
                cls._producer = producer
                logger.info(
                    "Kafka producer started (brokers=%s)",
                    settings.kafka_bootstrap_servers,
                )
        return cls._producer  # type: ignore[return-value]

    @classmethod
    async def close_producer(cls) -> None:
        """Gracefully close the shared Kafka producer."""
        async with cls.get_lock():
            if cls._producer is not None:
                try:
                    await cls._producer.stop()
                except Exception as exc:
                    logger.warning("Error stopping Kafka producer: %s", exc)
                finally:
                    cls._producer = None

    # ------------------------------------------------------------------ #
    #  Context manager                                                     #
    # ------------------------------------------------------------------ #

    async def __aenter__(self) -> "LLMLogger":
        # Eagerly initialize the producer on entry so errors surface fast
        try:
            await self.get_producer()
        except (KafkaConnectionError, Exception) as exc:
            logger.warning(
                "Could not connect to Kafka on startup: %s — logs will use HTTP fallback.",
                exc,
            )
        return self

    async def __aexit__(
        self,
        exc_type: type | None,
        exc_val: BaseException | None,
        exc_tb: object | None,
    ) -> None:
        # Producer is shared; don't stop it per-instance.
        pass

    # ------------------------------------------------------------------ #
    #  Core call wrapper                                                   #
    # ------------------------------------------------------------------ #

    async def call(
        self,
        provider: LLMProvider,
        messages: list[dict],
        model: str,
        session_id: str,
        stream: bool = True,
        message_id: Optional[str] = None,
        usage_out: Optional[dict] = None,
        **kwargs: Any,
    ) -> AsyncIterator[str]:
        """
        Wrap a provider call with timing, token capture, PII redaction, and Kafka logging.

        For streaming mode, yields each token string.
        For non-streaming mode, yields a single string (the full response).

        Always emits an InferenceLog to Kafka as a fire-and-forget task.
        """
        log_uuid = str(uuid.uuid4())
        request_ts = datetime.now(timezone.utc)
        request_ts_str = request_ts.isoformat()
        start_ns = time.monotonic_ns()

        ttfb_ms: Optional[float] = None
        input_tokens: int = 0
        output_tokens: int = 0
        status = "success"
        error_type: Optional[str] = None
        error_message: Optional[str] = None
        response_content: list[str] = []

        # Build prompt preview (PII-redacted)
        raw_prompt = " ".join(
            m.get("content", "") for m in messages if m.get("content")
        )
        if settings.pii_redaction_enabled:
            input_preview = await redact_async(raw_prompt[:_PREVIEW_MAX_CHARS])
        else:
            input_preview = raw_prompt[:_PREVIEW_MAX_CHARS]

        try:
            if stream:
                first_token = True
                async for token in provider.stream(messages, model, **kwargs):
                    # Detect usage sentinel emitted by providers
                    if token.startswith("__usage__:"):
                        parts = token.split(":")
                        if len(parts) == 3:
                            try:
                                input_tokens = int(parts[1])
                                output_tokens = int(parts[2])
                            except ValueError:
                                pass
                        continue  # Do NOT yield the sentinel to the caller

                    if first_token:
                        ttfb_ms = (time.monotonic_ns() - start_ns) / 1_000_000
                        first_token = False

                    response_content.append(token)
                    yield token

            else:
                result = await provider.complete(messages, model, **kwargs)
                content = result.get("content", "")
                input_tokens = result.get("input_tokens", 0)
                output_tokens = result.get("output_tokens", 0)
                response_content.append(content)
                yield content

        except asyncio.CancelledError:
            status = "cancelled"
            raise
        except Exception as exc:
            status = "error"
            error_type = type(exc).__name__
            error_message = str(exc)
            logger.error(
                "LLM call failed [provider=%s model=%s]: %s",
                provider.name,
                model,
                exc,
            )
            raise
        finally:
            total_latency_ms = (time.monotonic_ns() - start_ns) / 1_000_000
            response_ts_str = datetime.now(timezone.utc).isoformat()

            full_response = "".join(response_content)
            response_preview_raw = full_response[:_PREVIEW_MAX_CHARS]
            if settings.pii_redaction_enabled:
                output_preview = await redact_async(response_preview_raw)
            else:
                output_preview = response_preview_raw

            if usage_out is not None:
                usage_out["input_tokens"] = input_tokens
                usage_out["output_tokens"] = output_tokens
                usage_out["total_tokens"] = input_tokens + output_tokens
                usage_out["ttfb_ms"] = ttfb_ms
                usage_out["total_latency_ms"] = total_latency_ms

            log = InferenceLog(
                id=log_uuid,
                session_id=session_id,
                message_id=message_id,
                provider=provider.name,
                model=model,
                request_ts=request_ts_str,
                response_ts=response_ts_str,
                ttfb_ms=ttfb_ms,
                total_latency_ms=total_latency_ms,
                input_tokens=input_tokens,
                output_tokens=output_tokens,
                total_tokens=input_tokens + output_tokens,
                status=status,
                error_type=error_type,
                error_message=error_message,
                http_status=kwargs.get("http_status") or (200 if status == "success" else None),
                input_preview=input_preview,
                output_preview=output_preview,
                raw_metadata=kwargs.get("raw_metadata") or {},
            )

            # Fire-and-forget: never block the response path
            asyncio.create_task(self._produce_log(log))

    # ------------------------------------------------------------------ #
    #  Kafka publishing                                                    #
    # ------------------------------------------------------------------ #

    async def _produce_log(self, log: InferenceLog) -> None:
        """Send the InferenceLog to Kafka; fall back to HTTP on failure."""
        payload = log.model_dump()
        try:
            producer = await self.get_producer()
            await producer.send_and_wait(settings.kafka_topic, value=payload)
            logger.debug("InferenceLog published to Kafka [id=%s]", log.id)
        except (KafkaConnectionError, KafkaError, Exception) as exc:
            logger.warning(
                "Kafka publish failed [id=%s]: %s — trying HTTP fallback.",
                log.id,
                exc,
            )
            await self._fallback_http_log(log)

    async def _fallback_http_log(self, log: InferenceLog) -> None:
        """
        HTTP fallback when Kafka is unavailable.
        Logs to stderr (structured JSON) so log shippers can capture it.
        In production you'd POST to an internal log-ingestion service here.
        """
        import sys

        payload_str = log.model_dump_json()
        print(f"[INFERENCE_LOG_FALLBACK] {payload_str}", file=sys.stderr, flush=True)
