"""
processor.py — Core event processing logic for the ingestion worker.

Responsibilities:
  1. Check whether the referenced session exists; create a stub if it does not.
  2. Upsert the InferenceLog record (idempotent via primary key 'id').
  3. Touch Session.updated_at so the session reflects the latest activity.
  4. Emit Prometheus metrics (latency, token counts, error rate).
  5. Route permanently-failed events to the dead_letter_logs table.
"""

from __future__ import annotations

import logging
import time
import uuid
from typing import Any

from sqlalchemy import select, update
from sqlalchemy.dialects.postgresql import insert as pg_insert
from sqlalchemy.ext.asyncio import AsyncSession

from db.models import DeadLetterLog, InferenceLog, Session, Message
from metrics import (
    db_write_latency_ms,
    ingestion_errors_total,
    ingestion_events_total,
    ingestion_latency_ms,
)
from schemas import InferenceLogPayload

logger = logging.getLogger(__name__)


# ---------------------------------------------------------------------------
# Helpers
# ---------------------------------------------------------------------------


def _parse_uuid(value: str | None) -> uuid.UUID | None:
    """Return a UUID object or None; raises ValueError for malformed strings."""
    if value is None:
        return None
    return uuid.UUID(value)


async def _ensure_session(session_id: uuid.UUID, db: AsyncSession) -> None:
    """
    Verify the session row exists.  If it does not, create a minimal stub
    concurrency-safely using ON CONFLICT DO NOTHING.
    """
    stmt = pg_insert(Session).values(
        id=session_id,
        title="[auto-created by ingestion worker]",
        status="active",
    ).on_conflict_do_nothing(index_elements=["id"])
    await db.execute(stmt)


async def _ensure_message(message_id: uuid.UUID, session_id: uuid.UUID, db: AsyncSession) -> None:
    """
    Verify the message row exists. If it does not, create a minimal stub message
    concurrency-safely using ON CONFLICT DO NOTHING.
    """
    stmt = pg_insert(Message).values(
        id=message_id,
        session_id=session_id,
        role="assistant",
        content="[auto-created stub message]",
        status="cancelled",
    ).on_conflict_do_nothing(index_elements=["id"])
    await db.execute(stmt)


# ---------------------------------------------------------------------------
# Public API
# ---------------------------------------------------------------------------


async def process_event(
    payload: InferenceLogPayload,
    db: AsyncSession,
    kafka_topic: str | None = None,
    kafka_partition: int | None = None,
    kafka_offset: int | None = None,
) -> bool:
    """
    Validate, enrich, and persist one inference log event.

    Returns True on success, False if the event must be dead-lettered.
    Raises on transient DB errors so the caller can retry.
    """
    t0 = time.monotonic()

    try:
        session_uuid = _parse_uuid(payload.session_id)
        message_uuid = _parse_uuid(payload.message_id)
        log_uuid = _parse_uuid(payload.id)
    except ValueError as exc:
        logger.error("UUID parse failed for id=%s: %s", payload.id, exc)
        ingestion_errors_total.labels(error_type="validation").inc()
        return False

    db_t0 = time.monotonic()

    async with db.begin():
        # 1. Ensure session exists
        await _ensure_session(session_uuid, db)

        # 2. Ensure message exists if message_id is provided
        if message_uuid is not None:
            await _ensure_message(message_uuid, session_uuid, db)

        # 2. Upsert InferenceLog (idempotent on id)
        stmt = (
            pg_insert(InferenceLog)
            .values(
                id=log_uuid,
                session_id=session_uuid,
                message_id=message_uuid,
                provider=payload.provider,
                model=payload.model,
                request_ts=payload.request_ts,
                response_ts=payload.response_ts,
                total_latency_ms=payload.total_latency_ms,
                ttfb_ms=payload.ttfb_ms,
                input_tokens=payload.input_tokens,
                output_tokens=payload.output_tokens,
                total_tokens=payload.total_tokens,
                status=payload.status,
                error_type=payload.error_type,
                error_message=payload.error_message,
                http_status=payload.http_status,
                input_preview=payload.input_preview,
                output_preview=payload.output_preview,
                raw_metadata=payload.raw_metadata,
            )
            .on_conflict_do_update(
                index_elements=["id"],
                set_=dict(
                    response_ts=payload.response_ts,
                    total_latency_ms=payload.total_latency_ms,
                    ttfb_ms=payload.ttfb_ms,
                    input_tokens=payload.input_tokens,
                    output_tokens=payload.output_tokens,
                    total_tokens=payload.total_tokens,
                    status=payload.status,
                    error_type=payload.error_type,
                    error_message=payload.error_message,
                    http_status=payload.http_status,
                    input_preview=payload.input_preview,
                    output_preview=payload.output_preview,
                    raw_metadata=payload.raw_metadata,
                ),
            )
        )
        await db.execute(stmt)

        # 3. Touch Session.updated_at
        await db.execute(
            update(Session)
            .where(Session.id == session_uuid)
            .values(updated_at=payload.response_ts or payload.request_ts)
        )

    db_elapsed_ms = (time.monotonic() - db_t0) * 1000
    db_write_latency_ms.observe(db_elapsed_ms)

    # 4. Emit metrics
    ingestion_events_total.labels(status="success").inc()

    elapsed_ms = (time.monotonic() - t0) * 1000
    ingestion_latency_ms.observe(elapsed_ms)

    logger.debug(
        "Ingested id=%s session=%s provider=%s status=%s latency=%.1fms",
        payload.id,
        payload.session_id,
        payload.provider,
        payload.status,
        elapsed_ms,
    )
    return True


async def send_to_dead_letter(
    raw_payload: dict[str, Any],
    error: str,
    error_type: str,
    db: AsyncSession,
    retry_count: int = 0,
    kafka_topic: str | None = None,
    kafka_partition: int | None = None,
    kafka_offset: int | None = None,
) -> None:
    """Persist a failed event to dead_letter_logs for later inspection/replay."""
    record = DeadLetterLog(
        raw_payload=raw_payload,
        error_message=error,
        error_type=error_type,
        kafka_topic=kafka_topic,
        kafka_partition=kafka_partition,
        kafka_offset=kafka_offset,
        retry_count=retry_count,
    )
    async with db.begin():
        db.add(record)

    logger.warning(
        "Dead-lettered event: error_type=%s offset=%s error=%s",
        error_type,
        kafka_offset,
        error[:200],
    )
