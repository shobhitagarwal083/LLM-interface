import uuid
from datetime import datetime, timezone

from sqlalchemy import (
    BigInteger,
    Boolean,
    Column,
    DateTime,
    ForeignKey,
    Integer,
    String,
    Text,
)
from sqlalchemy.dialects.postgresql import JSONB, UUID
from sqlalchemy.orm import DeclarativeBase, relationship
from sqlalchemy.sql import func


def utcnow() -> datetime:
    return datetime.now(timezone.utc)


class Base(DeclarativeBase):
    pass


class Session(Base):
    """Represents a user chat session."""

    __tablename__ = "sessions"

    id = Column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    user_id = Column(String(255), nullable=True, index=True)
    title = Column(String(512), nullable=True)
    created_at = Column(
        DateTime(timezone=True), nullable=False, server_default=func.now()
    )
    updated_at = Column(
        DateTime(timezone=True),
        nullable=False,
        server_default=func.now(),
        onupdate=func.now(),
    )
    is_active = Column(Boolean, nullable=False, default=True)

    messages = relationship(
        "Message", back_populates="session", cascade="all, delete-orphan"
    )
    inference_logs = relationship(
        "InferenceLog", back_populates="session", cascade="all, delete-orphan"
    )


class Message(Base):
    """Individual chat message within a session."""

    __tablename__ = "messages"

    id = Column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    session_id = Column(
        UUID(as_uuid=True),
        ForeignKey("sessions.id", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )
    role = Column(String(32), nullable=False)  # user | assistant | system | tool
    content = Column(Text, nullable=False)
    provider = Column(String(64), nullable=True)
    model = Column(String(128), nullable=True)
    created_at = Column(
        DateTime(timezone=True), nullable=False, server_default=func.now()
    )
    token_count = Column(Integer, nullable=True)
    metadata_ = Column("metadata", JSONB, nullable=True)

    session = relationship("Session", back_populates="messages")
    inference_logs = relationship("InferenceLog", back_populates="message")


class InferenceLog(Base):
    """Per-inference telemetry record written by the ingestion worker."""

    __tablename__ = "inference_logs"

    id = Column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    log_id = Column(String(255), nullable=False, unique=True, index=True)
    session_id = Column(
        UUID(as_uuid=True),
        ForeignKey("sessions.id", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )
    message_id = Column(
        UUID(as_uuid=True),
        ForeignKey("messages.id", ondelete="SET NULL"),
        nullable=True,
        index=True,
    )
    provider = Column(String(64), nullable=False, index=True)
    model = Column(String(128), nullable=False, index=True)

    # Timing
    request_ts = Column(DateTime(timezone=True), nullable=False)
    response_ts = Column(DateTime(timezone=True), nullable=True)
    total_latency_ms = Column(Integer, nullable=True)
    ttfb_ms = Column(Integer, nullable=True)

    # Token usage
    input_tokens = Column(Integer, nullable=True)
    output_tokens = Column(Integer, nullable=True)
    total_tokens = Column(Integer, nullable=True)

    # Outcome
    status = Column(String(32), nullable=False, index=True)  # success|error|cancelled
    error_type = Column(String(128), nullable=True)
    error_message = Column(Text, nullable=True)
    http_status = Column(Integer, nullable=True)

    # Previews (truncated for storage)
    input_preview = Column(Text, nullable=True)
    output_preview = Column(Text, nullable=True)

    # Arbitrary extra metadata
    raw_metadata = Column(JSONB, nullable=True)

    created_at = Column(
        DateTime(timezone=True), nullable=False, server_default=func.now()
    )

    session = relationship("Session", back_populates="inference_logs")
    message = relationship("Message", back_populates="inference_logs")


class DeadLetterLog(Base):
    """Failed Kafka messages that could not be ingested after all retries."""

    __tablename__ = "dead_letter_logs"

    id = Column(BigInteger, primary_key=True, autoincrement=True)
    raw_payload = Column(JSONB, nullable=False)
    error_message = Column(Text, nullable=False)
    error_type = Column(String(128), nullable=True)
    kafka_topic = Column(String(255), nullable=True)
    kafka_partition = Column(Integer, nullable=True)
    kafka_offset = Column(BigInteger, nullable=True)
    retry_count = Column(Integer, nullable=False, default=0)
    created_at = Column(
        DateTime(timezone=True), nullable=False, server_default=func.now()
    )
    resolved = Column(Boolean, nullable=False, default=False)
    resolved_at = Column(DateTime(timezone=True), nullable=True)
