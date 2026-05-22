"""
health.py — liveness / readiness and Prometheus metrics endpoints.
"""
from datetime import datetime, timezone

from fastapi import APIRouter
from fastapi.responses import PlainTextResponse
from prometheus_client import CONTENT_TYPE_LATEST, generate_latest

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


@router.get("/metrics", response_class=PlainTextResponse)
async def prometheus_metrics() -> PlainTextResponse:
    """
    Expose Prometheus metrics in the standard text exposition format.
    Scraped by Prometheus / Grafana Agent.
    """
    data = generate_latest()
    return PlainTextResponse(content=data, media_type=CONTENT_TYPE_LATEST)
