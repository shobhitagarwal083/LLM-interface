"""
chat.py — streaming chat endpoints.

Routes:
  POST /chat/stream           SSE streaming chat
  GET  /chat/{session_id}/messages   Fetch all messages in a session
"""
import asyncio
import json
import logging
import uuid
from datetime import datetime, timezone
from typing import AsyncIterator

from fastapi import APIRouter, Depends, HTTPException, Request, status
from fastapi.responses import StreamingResponse
from pydantic import BaseModel, Field
from sqlalchemy import select, update
from sqlalchemy.ext.asyncio import AsyncSession

from config import settings
from db.models import Message, Session
from db.session import get_db
from metrics import (
    llm_active_sessions,
    llm_errors_total,
    llm_latency_ms,
    llm_requests_total,
    llm_tokens_total,
    llm_ttfb_ms,
)
from providers import get_provider
from sdk.logger import LLMLogger
from sdk.pii_redactor import redact_async

logger = logging.getLogger(__name__)

router = APIRouter(prefix="/chat", tags=["chat"])


# ──────────────────────────────────────────────────────────────────────────────
# Request / Response models
# ──────────────────────────────────────────────────────────────────────────────


class ChatStreamRequest(BaseModel):
    session_id: str = Field(
        default_factory=lambda: str(uuid.uuid4()),
        description="UUID of the session. Created automatically if not supplied.",
    )
    message: str = Field(..., min_length=1, description="The user message text.")
    provider: str = Field(
        default_factory=lambda: settings.default_provider,
        description="LLM provider: openai | anthropic | gemini",
    )
    model: str = Field(
        default_factory=lambda: settings.default_model,
        description="Model identifier (provider-specific).",
    )


class MessageOut(BaseModel):
    id: str
    session_id: str
    role: str
    content: str
    content_redacted: str | None
    created_at: datetime
    sequence_num: int
    token_count: int | None
    status: str

    model_config = {"from_attributes": True}


# ──────────────────────────────────────────────────────────────────────────────
# Helpers
# ──────────────────────────────────────────────────────────────────────────────


async def _get_or_create_session(
    db: AsyncSession,
    session_id: str,
    provider: str,
    model: str,
) -> Session:
    """Load an existing session or create a new one."""
    result = await db.execute(
        select(Session).where(Session.id == uuid.UUID(session_id))
    )
    session = result.scalar_one_or_none()

    if session is None:
        session = Session(
            id=uuid.UUID(session_id),
            provider=provider,
            model=model,
            status="active",
            message_count=0,
        )
        db.add(session)
        await db.flush()
        llm_active_sessions.inc()

    return session


async def _add_message(
    db: AsyncSession,
    session: Session,
    role: str,
    content: str,
    token_count: int | None = None,
    msg_status: str = "completed",
    message_id: uuid.UUID | None = None,
) -> Message:
    """Persist a message and increment the session message_count."""
    content_redacted = None
    if settings.pii_redaction_enabled and role in ("user", "assistant"):
        content_redacted = await redact_async(content)

    if message_id:
        # Check if a stub message was already created by the ingestion worker
        result = await db.execute(select(Message).where(Message.id == message_id))
        msg = result.scalar_one_or_none()
        if msg:
            # Update the stub message with the real content
            msg.role = role
            msg.content = content
            msg.content_redacted = content_redacted
            msg.token_count = token_count
            msg.status = msg_status
            msg.created_at = datetime.now(timezone.utc)
            msg.sequence_num = session.message_count
            # Since it was a stub, it wasn't counted in the session's message_count yet
            session.message_count += 1
            session.updated_at = datetime.now(timezone.utc)
            await db.flush()
            return msg

    msg = Message(
        id=message_id or uuid.uuid4(),
        session_id=session.id,
        role=role,
        content=content,
        content_redacted=content_redacted,
        sequence_num=session.message_count,
        token_count=token_count,
        status=msg_status,
    )
    db.add(msg)
    session.message_count += 1
    session.updated_at = datetime.now(timezone.utc)
    await db.flush()
    return msg


def _build_message_history(messages: list[Message]) -> list[dict]:
    """Convert ORM Message rows to OpenAI-style dicts."""
    return [{"role": m.role, "content": m.content} for m in messages]


# ──────────────────────────────────────────────────────────────────────────────
# SSE token generator
# ──────────────────────────────────────────────────────────────────────────────


async def _sse_generator(
    request: Request,
    session_id: str,
    user_message: str,
    provider_name: str,
    model: str,
    db: AsyncSession,
) -> AsyncIterator[str]:
    """
    Core SSE generator:
      1. Load/create session
      2. Save user message
      3. Stream LLM tokens via LLMLogger
      4. Save assistant message on completion
      5. Handle CancelledError for client disconnect
    """
    provider = get_provider(provider_name)

    # Load session & history
    session = await _get_or_create_session(db, session_id, provider_name, model)

    # Set title dynamically based on the first user message
    if not session.title:
        session.title = user_message[:40] + ("..." if len(user_message) > 40 else "")

    # Fetch previous messages for context
    history_result = await db.execute(
        select(Message)
        .where(Message.session_id == session.id)
        .order_by(Message.created_at.asc())
    )
    history_messages = list(history_result.scalars().all())

    # Persist user message
    await _add_message(db, session, "user", user_message)
    await db.commit()

    # Build full message history for the provider
    messages = _build_message_history(history_messages) + [
        {"role": "user", "content": user_message}
    ]

    response_tokens: list[str] = []
    input_tokens: int = 0
    output_tokens: int = 0
    msg_status = "completed"
    assistant_message_id = uuid.uuid4()
    usage_out: dict = {}

    try:
        async with LLMLogger() as llm_logger:
            async for token in llm_logger.call(
                provider=provider,
                messages=messages,
                model=model,
                session_id=session_id,
                stream=True,
                message_id=str(assistant_message_id),
                usage_out=usage_out,
            ):
                # Check for client disconnect on each token
                if await request.is_disconnected():
                    msg_status = "cancelled"
                    break

                response_tokens.append(token)
                payload = json.dumps({"token": token})
                yield f"data: {payload}\n\n"

        # Update token counts from usage_out after successful iterator completion
        input_tokens = usage_out.get("input_tokens", 0)
        output_tokens = usage_out.get("output_tokens", 0)

        # Emit done event with usage
        done_payload = json.dumps(
            {
                "done": True,
                "usage": {
                    "input_tokens": input_tokens,
                    "output_tokens": output_tokens,
                },
            }
        )
        yield f"data: {done_payload}\n\n"

        # Update metrics
        llm_requests_total.labels(
            provider=provider_name, model=model, status="success"
        ).inc()
        # Update tokens total metrics too
        llm_tokens_total.labels(provider=provider_name, model=model, token_type="input").inc(input_tokens)
        llm_tokens_total.labels(provider=provider_name, model=model, token_type="output").inc(output_tokens)

        # Observe latency
        ttfb = usage_out.get("ttfb_ms")
        latency = usage_out.get("total_latency_ms")
        if ttfb is not None:
            llm_ttfb_ms.labels(provider=provider_name, model=model).observe(ttfb)
        if latency is not None:
            llm_latency_ms.labels(provider=provider_name, model=model).observe(latency)

    except asyncio.CancelledError:
        msg_status = "cancelled"
        input_tokens = usage_out.get("input_tokens", 0)
        output_tokens = usage_out.get("output_tokens", 0)
        llm_requests_total.labels(
            provider=provider_name, model=model, status="cancelled"
        ).inc()

        # Observe latency
        ttfb = usage_out.get("ttfb_ms")
        latency = usage_out.get("total_latency_ms")
        if ttfb is not None:
            llm_ttfb_ms.labels(provider=provider_name, model=model).observe(ttfb)
        if latency is not None:
            llm_latency_ms.labels(provider=provider_name, model=model).observe(latency)
        raise

    except Exception as exc:
        msg_status = "error"
        input_tokens = usage_out.get("input_tokens", 0)
        output_tokens = usage_out.get("output_tokens", 0)
        error_type = type(exc).__name__
        llm_requests_total.labels(
            provider=provider_name, model=model, status="error"
        ).inc()
        llm_errors_total.labels(
            provider=provider_name, model=model, error_type=error_type
        ).inc()

        # Observe latency
        ttfb = usage_out.get("ttfb_ms")
        latency = usage_out.get("total_latency_ms")
        if ttfb is not None:
            llm_ttfb_ms.labels(provider=provider_name, model=model).observe(ttfb)
        if latency is not None:
            llm_latency_ms.labels(provider=provider_name, model=model).observe(latency)

        error_payload = json.dumps({"error": str(exc), "error_type": error_type})
        yield f"data: {error_payload}\n\n"

    finally:
        # Save assistant message (even partial on cancel or error)
        input_tokens = usage_out.get("input_tokens", 0)
        output_tokens = usage_out.get("output_tokens", 0)
        full_response = "".join(response_tokens)
        was_cancelled = False

        if full_response or msg_status in ("error", "cancelled"):
            async def save_final():
                try:
                    # Reload session in case it was committed separately
                    await db.refresh(session)
                    await _add_message(
                        db,
                        session,
                        "assistant",
                        full_response,
                        token_count=output_tokens or None,
                        msg_status=msg_status,
                        message_id=assistant_message_id,
                    )
                    await db.commit()
                except Exception as e:
                    logger.error("Error saving final assistant message: %s", e)
                    await db.rollback()

            save_task = asyncio.create_task(save_final())
            while not save_task.done():
                try:
                    await asyncio.shield(save_task)
                except asyncio.CancelledError:
                    was_cancelled = True

        if was_cancelled:
            raise asyncio.CancelledError()


# ──────────────────────────────────────────────────────────────────────────────
# Endpoints
# ──────────────────────────────────────────────────────────────────────────────


@router.post("/stream")
async def chat_stream(
    body: ChatStreamRequest,
    request: Request,
    db: AsyncSession = Depends(get_db),
) -> StreamingResponse:
    """
    SSE endpoint that streams LLM tokens back to the client.

    Response format (each line):
        data: {"token": "..."}\n\n
        data: {"done": true, "usage": {"input_tokens": N, "output_tokens": N}}\n\n
    """
    return StreamingResponse(
        _sse_generator(
            request=request,
            session_id=body.session_id,
            user_message=body.message,
            provider_name=body.provider,
            model=body.model,
            db=db,
        ),
        media_type="text/event-stream",
        headers={
            "Cache-Control": "no-cache",
            "X-Accel-Buffering": "no",
            "Connection": "keep-alive",
        },
    )


@router.get("/{session_id}/messages", response_model=list[MessageOut])
async def get_session_messages(
    session_id: str,
    db: AsyncSession = Depends(get_db),
) -> list[MessageOut]:
    """Return all messages for a session in sequence order."""
    try:
        sid = uuid.UUID(session_id)
    except ValueError:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail="session_id must be a valid UUID.",
        )

    # Verify session exists
    sess_result = await db.execute(select(Session).where(Session.id == sid))
    if sess_result.scalar_one_or_none() is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"Session '{session_id}' not found.",
        )

    result = await db.execute(
        select(Message)
        .where(Message.session_id == sid)
        .order_by(Message.created_at.asc())
    )
    messages = result.scalars().all()
    return [
        MessageOut(
            id=str(m.id),
            session_id=str(m.session_id),
            role=m.role,
            content=m.content,
            content_redacted=m.content_redacted,
            created_at=m.created_at,
            sequence_num=m.sequence_num,
            token_count=m.token_count,
            status=m.status,
        )
        for m in messages
    ]
