"""
conversations.py — CRUD endpoints for chat sessions.

Routes:
  GET    /conversations                       Paginated session list
  GET    /conversations/{session_id}          Session detail
  DELETE /conversations/{session_id}          Soft-delete (status=cancelled)
  POST   /conversations/{session_id}/resume   Reactivate session + return history
"""
import uuid
import logging
from datetime import datetime, timezone
from typing import Any, Optional

from fastapi import APIRouter, Depends, HTTPException, Query, status
from pydantic import BaseModel
from sqlalchemy import func, select, update
from sqlalchemy.ext.asyncio import AsyncSession

from db.models import Message, Session
from db.session import get_db
from metrics import llm_active_sessions

logger = logging.getLogger(__name__)

router = APIRouter(prefix="/conversations", tags=["conversations"])


# ──────────────────────────────────────────────────────────────────────────────
# Response models
# ──────────────────────────────────────────────────────────────────────────────


class SessionSummary(BaseModel):
    id: str
    title: Optional[str]
    status: str
    provider: str
    model: str
    message_count: int
    created_at: datetime
    updated_at: datetime

    model_config = {"from_attributes": True}


class SessionDetail(SessionSummary):
    metadata_: Optional[dict[str, Any]] = None


class MessageOut(BaseModel):
    id: str
    session_id: str
    role: str
    content: str
    content_redacted: Optional[str]
    created_at: datetime
    sequence_num: int
    token_count: Optional[int]
    status: str

    model_config = {"from_attributes": True}


class ResumeResponse(BaseModel):
    session: SessionDetail
    messages: list[MessageOut]


class PaginatedSessions(BaseModel):
    items: list[SessionSummary]
    total: int
    page: int
    page_size: int
    pages: int


# ──────────────────────────────────────────────────────────────────────────────
# Helpers
# ──────────────────────────────────────────────────────────────────────────────


def _session_to_summary(s: Session) -> SessionSummary:
    return SessionSummary(
        id=str(s.id),
        title=s.title,
        status=s.status,
        provider=s.provider,
        model=s.model,
        message_count=s.message_count,
        created_at=s.created_at,
        updated_at=s.updated_at,
    )


def _session_to_detail(s: Session) -> SessionDetail:
    return SessionDetail(
        id=str(s.id),
        title=s.title,
        status=s.status,
        provider=s.provider,
        model=s.model,
        message_count=s.message_count,
        created_at=s.created_at,
        updated_at=s.updated_at,
        metadata_=s.metadata_,
    )


def _message_to_out(m: Message) -> MessageOut:
    return MessageOut(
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


async def _get_session_or_404(db: AsyncSession, session_id: str) -> Session:
    try:
        sid = uuid.UUID(session_id)
    except ValueError:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail="session_id must be a valid UUID.",
        )

    result = await db.execute(select(Session).where(Session.id == sid))
    session = result.scalar_one_or_none()
    if session is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"Session '{session_id}' not found.",
        )
    return session


# ──────────────────────────────────────────────────────────────────────────────
# Endpoints
# ──────────────────────────────────────────────────────────────────────────────


@router.get("", response_model=PaginatedSessions)
async def list_conversations(
    page: int = Query(default=1, ge=1, description="Page number (1-indexed)"),
    page_size: int = Query(default=20, ge=1, le=100, description="Items per page"),
    status_filter: Optional[str] = Query(
        default=None, alias="status", description="Filter by status"
    ),
    db: AsyncSession = Depends(get_db),
) -> PaginatedSessions:
    """
    List all conversation sessions, newest first, with optional status filter.
    Returns paginated results.
    """
    base_query = select(Session)
    count_query = select(func.count()).select_from(Session)

    if status_filter:
        base_query = base_query.where(Session.status == status_filter)
        count_query = count_query.where(Session.status == status_filter)

    total_result = await db.execute(count_query)
    total: int = total_result.scalar_one()

    offset = (page - 1) * page_size
    sessions_result = await db.execute(
        base_query.order_by(Session.updated_at.desc()).offset(offset).limit(page_size)
    )
    sessions = sessions_result.scalars().all()

    import math
    pages = max(1, math.ceil(total / page_size))

    return PaginatedSessions(
        items=[_session_to_summary(s) for s in sessions],
        total=total,
        page=page,
        page_size=page_size,
        pages=pages,
    )


@router.get("/{session_id}", response_model=SessionDetail)
async def get_conversation(
    session_id: str,
    db: AsyncSession = Depends(get_db),
) -> SessionDetail:
    """Retrieve full detail for a single conversation session."""
    session = await _get_session_or_404(db, session_id)
    return _session_to_detail(session)


@router.delete("/{session_id}", status_code=status.HTTP_200_OK)
async def delete_conversation(
    session_id: str,
    db: AsyncSession = Depends(get_db),
) -> dict:
    """
    Soft-delete a session by setting status='cancelled'.
    Messages are retained in the database.
    """
    session = await _get_session_or_404(db, session_id)

    if session.status == "cancelled":
        return {"message": "Session already cancelled.", "session_id": session_id}

    session.status = "cancelled"
    session.updated_at = datetime.now(timezone.utc)
    await db.commit()

    # Decrement gauge only if it was previously active
    try:
        llm_active_sessions.dec()
    except Exception:
        pass

    return {"message": "Session cancelled successfully.", "session_id": session_id}


@router.post("/{session_id}/resume", response_model=ResumeResponse)
async def resume_conversation(
    session_id: str,
    db: AsyncSession = Depends(get_db),
) -> ResumeResponse:
    """
    Mark a session as active again and return its full message history.
    Useful for reconnecting to a previously paused/cancelled session.
    """
    session = await _get_session_or_404(db, session_id)

    was_inactive = session.status != "active"
    session.status = "active"
    session.updated_at = datetime.now(timezone.utc)
    await db.commit()
    await db.refresh(session)

    if was_inactive:
        llm_active_sessions.inc()

    # Fetch full message history
    msgs_result = await db.execute(
        select(Message)
        .where(Message.session_id == session.id)
        .order_by(Message.created_at.asc())
    )
    messages = msgs_result.scalars().all()

    return ResumeResponse(
        session=_session_to_detail(session),
        messages=[_message_to_out(m) for m in messages],
    )
