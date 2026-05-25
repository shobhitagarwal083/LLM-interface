from __future__ import annotations

from datetime import datetime
from typing import Any, Optional

from pydantic import BaseModel, field_validator, model_validator


class InferenceLogPayload(BaseModel):
    """Pydantic schema for a Kafka event produced by the chat-api."""

    id: str
    session_id: str
    message_id: Optional[str] = None
    provider: str
    model: str
    request_ts: datetime
    response_ts: Optional[datetime] = None
    total_latency_ms: Optional[float] = None
    ttfb_ms: Optional[float] = None
    input_tokens: Optional[int] = None
    output_tokens: Optional[int] = None
    total_tokens: Optional[int] = None
    status: str  # success | error | cancelled
    error_type: Optional[str] = None
    error_message: Optional[str] = None
    http_status: Optional[int] = None
    input_preview: Optional[str] = None
    output_preview: Optional[str] = None
    raw_metadata: Optional[dict[str, Any]] = None

    # ------------------------------------------------------------------
    # Validators
    # ------------------------------------------------------------------

    @field_validator("provider")
    @classmethod
    def validate_provider(cls, v: str) -> str:
        allowed = {"openai", "anthropic", "google", "gemini", "openrouter"}
        if v not in allowed:
            raise ValueError(
                f"Unknown provider '{v}'. Allowed values: {sorted(allowed)}"
            )
        return v

    @field_validator("status")
    @classmethod
    def validate_status(cls, v: str) -> str:
        allowed = {"success", "error", "cancelled"}
        if v not in allowed:
            raise ValueError(
                f"Unknown status '{v}'. Allowed values: {sorted(allowed)}"
            )
        return v

    @model_validator(mode="after")
    def derive_total_tokens(self) -> "InferenceLogPayload":
        """If total_tokens is absent but both token counts are present, derive it."""
        if (
            self.total_tokens is None
            and self.input_tokens is not None
            and self.output_tokens is not None
        ):
            self.total_tokens = self.input_tokens + self.output_tokens
        return self
