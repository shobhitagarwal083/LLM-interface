"""
health.py — liveness / readiness and Prometheus metrics endpoints.
"""
from datetime import datetime, timezone

from fastapi import APIRouter, Depends, HTTPException, status
from fastapi.responses import PlainTextResponse
from prometheus_client import CONTENT_TYPE_LATEST, generate_latest
from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from db.models import InferenceLog, Session
from db.session import get_db

router = APIRouter(tags=["observability"])

# Application version — bump this on each release
APP_VERSION = "1.0.0"


@router.get("/health")
async def health_check() -> dict:
    """
    Liveness probe.  Returns 200 with service metadata when the process is alive.
    """
    return {
        "status": "ok",
        "timestamp": datetime.now(timezone.utc).isoformat(),
        "version": APP_VERSION,
    }


@router.get("/health/readiness")
async def readiness_check(db: AsyncSession = Depends(get_db)) -> dict:
    """
    Readiness probe. Verifies that backend dependencies (specifically DB) are reachable.
    """
    try:
        from sqlalchemy import text
        await db.execute(text("SELECT 1"))
        return {
            "status": "ok",
            "db": "connected",
            "timestamp": datetime.now(timezone.utc).isoformat(),
        }
    except Exception as exc:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail=f"Database connectivity check failed: {exc}",
        )


@router.get("/stats")
async def get_stats(db: AsyncSession = Depends(get_db)) -> dict:
    """
    Get aggregated system statistics.
    """
    try:
        # Count active sessions
        active_sessions_q = await db.execute(
            select(func.count()).select_from(Session).where(Session.status == "active")
        )
        active_sessions = active_sessions_q.scalar() or 0

        # Count total requests
        total_requests_q = await db.execute(
            select(func.count()).select_from(InferenceLog)
        )
        total_requests = total_requests_q.scalar() or 0

        # Count error requests
        error_requests_q = await db.execute(
            select(func.count()).select_from(InferenceLog).where(InferenceLog.status == "error")
        )
        error_requests = error_requests_q.scalar() or 0

        error_rate = 0.0
        if total_requests > 0:
            error_rate = float(error_requests) / float(total_requests)

        # Average latency
        avg_latency_q = await db.execute(
            select(func.avg(InferenceLog.total_latency_ms)).select_from(InferenceLog)
        )
        avg_latency = avg_latency_q.scalar() or 0.0

        return {
            "total_requests": total_requests,
            "error_rate": error_rate,
            "avg_latency_ms": float(avg_latency),
            "active_sessions": active_sessions,
        }
    except Exception as exc:
        return {
            "total_requests": 0,
            "error_rate": 0.0,
            "avg_latency_ms": 0.0,
            "active_sessions": 0,
            "error": str(exc),
        }


@router.get("/metrics", response_class=PlainTextResponse)
async def prometheus_metrics() -> PlainTextResponse:
    """
    Expose Prometheus metrics in the standard text exposition format.
    Scraped by Prometheus / Grafana Agent.
    """
    data = generate_latest()
    return PlainTextResponse(content=data, media_type=CONTENT_TYPE_LATEST)
