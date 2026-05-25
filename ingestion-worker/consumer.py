"""
consumer.py — AIOKafka consumer loop with retry, dead-letter routing, and
manual offset commit for exactly-once-equivalent semantics.

Flow per message:
  1. Deserialize JSON bytes → dict
  2. Validate dict → InferenceLogPayload (Pydantic)
     • Validation failure  → dead-letter immediately, commit offset
  3. Call process_event() with exponential-backoff retry (up to max_retries)
     • All retries exhausted → dead-letter, commit offset
  4. On success → commit offset
  5. Emit Prometheus metrics throughout
"""

from __future__ import annotations

import asyncio
import json
import logging
from typing import Any

from aiokafka import AIOKafkaConsumer, TopicPartition
from aiokafka.errors import KafkaError
from pydantic import ValidationError

from config import settings
from db.session import AsyncSessionLocal
from metrics import (
    dead_letter_total,
    ingestion_errors_total,
    ingestion_events_total,
    kafka_consumer_lag,
    retry_attempts_total,
)
from processor import process_event, send_to_dead_letter
from schemas import InferenceLogPayload

logger = logging.getLogger(__name__)


# ---------------------------------------------------------------------------
# Retry helper
# ---------------------------------------------------------------------------


async def _process_with_retry(
    payload: InferenceLogPayload,
    raw: dict[str, Any],
    topic: str,
    partition: int,
    offset: int,
    max_retries: int,
    base_delay: float,
) -> bool:
    """
    Attempt process_event() up to *max_retries* times with exponential backoff.
    Returns True on success, False when all retries are exhausted or if it fails validation.
    """
    last_error: Exception | None = None
    validation_failed = False

    for attempt in range(1, max_retries + 1):
        try:
            async with AsyncSessionLocal() as db:
                success = await process_event(
                    payload,
                    db,
                    kafka_topic=topic,
                    kafka_partition=partition,
                    kafka_offset=offset,
                )
            if success:
                return True

            # process_event returned False → validation-level failure; no retry
            validation_failed = True
            break

        except Exception as exc:  # noqa: BLE001
            last_error = exc
            retry_attempts_total.inc()
            delay = base_delay * (2 ** (attempt - 1))
            logger.warning(
                "process_event failed (attempt %d/%d) for offset=%d: %s. "
                "Retrying in %.1fs…",
                attempt,
                max_retries,
                offset,
                exc,
                delay,
            )
            if attempt < max_retries:
                await asyncio.sleep(delay)

    # If validation failed or retries were exhausted, dead-letter the message
    error_msg = "UUID parsing or other validation failed inside process_event" if validation_failed else str(last_error)
    error_type = "validation" if validation_failed else "db"

    if not validation_failed:
        ingestion_errors_total.labels(error_type="db").inc()
        logger.error(
            "All %d retries exhausted for offset=%d. Last error: %s",
            max_retries,
            offset,
            last_error,
        )

    try:
        async with AsyncSessionLocal() as db:
            await send_to_dead_letter(
                raw_payload=raw,
                error=error_msg,
                error_type=error_type,
                db=db,
                retry_count=0 if validation_failed else max_retries,
                kafka_topic=topic,
                kafka_partition=partition,
                kafka_offset=offset,
            )
        dead_letter_total.inc()
        ingestion_events_total.labels(status="dead_letter").inc()
    except Exception as dlq_exc:
        # Prevent poison-pill blockages: fallback to writing the error + payload to stderr
        import sys
        logger.critical(
            "CRITICAL: Failed to write event to dead-letter database table. "
            "Writing to stderr instead. Error: %s",
            dlq_exc,
        )
        print(
            f"[INGESTION_WORKER_DLQ_FALLBACK] {json.dumps({'raw_payload': raw, 'error': error_msg, 'error_type': error_type, 'kafka_offset': offset})}",
            file=sys.stderr,
            flush=True,
        )
        # Still mark as failed but don't raise, allowing the offset to be committed
        dead_letter_total.inc()
        ingestion_events_total.labels(status="dead_letter_fallback").inc()

    return False


# ---------------------------------------------------------------------------
# Main consumer loop
# ---------------------------------------------------------------------------


async def consume_events() -> None:
    """Start the AIOKafka consumer and process messages indefinitely."""
    consumer = AIOKafkaConsumer(
        settings.kafka_topic,
        bootstrap_servers=settings.kafka_bootstrap_servers,
        group_id=settings.kafka_group_id,
        auto_offset_reset=settings.kafka_auto_offset_reset,
        enable_auto_commit=False,
        value_deserializer=None,  # we handle bytes ourselves for better error capture
    )

    logger.info(
        "Starting Kafka consumer — topic=%s group=%s brokers=%s",
        settings.kafka_topic,
        settings.kafka_group_id,
        settings.kafka_bootstrap_servers,
    )

    await consumer.start()
    logger.info("Kafka consumer started successfully.")

    try:
        async for msg in consumer:
            topic: str = msg.topic
            partition: int = msg.partition
            offset: int = msg.offset

            logger.debug("Received msg topic=%s partition=%d offset=%d", topic, partition, offset)

            # ------------------------------------------------------------------
            # Step 1 — Deserialize JSON
            # ------------------------------------------------------------------
            raw: dict[str, Any] | None = None
            try:
                raw = json.loads(msg.value.decode("utf-8"))
            except (json.JSONDecodeError, UnicodeDecodeError) as exc:
                logger.error(
                    "JSON decode failed at offset=%d: %s", offset, exc
                )
                ingestion_errors_total.labels(error_type="deserialization").inc()
                # Cannot even build a raw dict; store raw bytes as string
                async with AsyncSessionLocal() as db:
                    await send_to_dead_letter(
                        raw_payload={"_raw": msg.value.decode("utf-8", errors="replace")},
                        error=str(exc),
                        error_type="deserialization",
                        db=db,
                        kafka_topic=topic,
                        kafka_partition=partition,
                        kafka_offset=offset,
                    )
                dead_letter_total.inc()
                ingestion_events_total.labels(status="dead_letter").inc()
                await consumer.commit()
                continue

            # ------------------------------------------------------------------
            # Step 2 — Pydantic validation
            # ------------------------------------------------------------------
            payload: InferenceLogPayload | None = None
            try:
                payload = InferenceLogPayload.model_validate(raw)
            except ValidationError as exc:
                logger.error(
                    "Validation failed at offset=%d: %s", offset, exc
                )
                ingestion_errors_total.labels(error_type="validation").inc()
                async with AsyncSessionLocal() as db:
                    await send_to_dead_letter(
                        raw_payload=raw,
                        error=str(exc),
                        error_type="validation",
                        db=db,
                        kafka_topic=topic,
                        kafka_partition=partition,
                        kafka_offset=offset,
                    )
                dead_letter_total.inc()
                ingestion_events_total.labels(status="dead_letter").inc()
                await consumer.commit()
                continue

            # ------------------------------------------------------------------
            # Step 3 — Process with retry + dead-letter on exhaustion
            # ------------------------------------------------------------------
            await _process_with_retry(
                payload=payload,
                raw=raw,
                topic=topic,
                partition=partition,
                offset=offset,
                max_retries=settings.max_retries,
                base_delay=settings.retry_delay_seconds,
            )

            # ------------------------------------------------------------------
            # Step 4 — Always commit the offset (at-least-once with idempotent
            #           upserts gives us effectively-once semantics)
            # ------------------------------------------------------------------
            await consumer.commit()

            # ------------------------------------------------------------------
            # Step 5 — Update consumer-lag gauge (best-effort)
            # ------------------------------------------------------------------
            try:
                tp = TopicPartition(topic, partition)
                committed = await consumer.committed(tp)
                if committed is not None:
                    end_offsets = await consumer.end_offsets([tp])
                    current_end = end_offsets.get(tp, 0)
                    lag = max(0, current_end - committed)
                    kafka_consumer_lag.set(lag)
            except Exception:
                pass  # lag metric is advisory; don't let it interrupt consumption

    except asyncio.CancelledError:
        logger.info("Consumer loop cancelled — shutting down gracefully.")
    except Exception as exc:  # noqa: BLE001
        logger.exception("Unhandled exception in consumer loop: %s", exc)
        raise
    finally:
        logger.info("Stopping Kafka consumer…")
        await consumer.stop()
        logger.info("Kafka consumer stopped.")
