"""
main.py — Entry point for the LLM Ingestion Worker.

Architecture:
  • A daemon thread runs a FastAPI/Uvicorn HTTP server on port 8001,
    exposing /health and /metrics endpoints for liveness probes and
    Prometheus scraping.
  • The main asyncio event loop drives the Kafka consumer (consume_events).
  • SIGTERM and SIGINT trigger graceful shutdown of both components.
"""

from __future__ import annotations

import asyncio
import logging
import signal
import sys
import threading

import uvicorn
from fastapi import FastAPI
from prometheus_client import CONTENT_TYPE_LATEST, generate_latest
from starlette.responses import Response

from config import settings
from consumer import consume_events

# ---------------------------------------------------------------------------
# Logging configuration
# ---------------------------------------------------------------------------
logging.basicConfig(
    level=logging.INFO,
    format="%(asctime)s [%(levelname)s] %(name)s — %(message)s",
    datefmt="%Y-%m-%dT%H:%M:%S",
    stream=sys.stdout,
)
logger = logging.getLogger(__name__)

# ---------------------------------------------------------------------------
# FastAPI application (health + metrics only)
# ---------------------------------------------------------------------------
app = FastAPI(
    title="LLM Ingestion Worker",
    description="Kafka → PostgreSQL ingestion service for LLM inference telemetry.",
    version="1.0.0",
    docs_url=None,   # disable Swagger UI in prod; enable if desired
    redoc_url=None,
)


@app.get("/health", tags=["observability"])
async def health() -> dict[str, str]:
    """Kubernetes liveness/readiness probe endpoint."""
    return {"status": "ok"}


@app.get("/metrics", tags=["observability"])
async def metrics() -> Response:
    """Prometheus metrics scrape endpoint."""
    return Response(generate_latest(), media_type=CONTENT_TYPE_LATEST)


# ---------------------------------------------------------------------------
# API server thread
# ---------------------------------------------------------------------------

_uvicorn_server: uvicorn.Server | None = None


def run_api() -> None:
    """Run Uvicorn in a dedicated daemon thread (blocking call)."""
    global _uvicorn_server
    config = uvicorn.Config(
        app=app,
        host="0.0.0.0",
        port=settings.metrics_port,
        log_level="warning",
        loop="none",      # we manage the event loop ourselves in the main thread
    )
    _uvicorn_server = uvicorn.Server(config)
    _uvicorn_server.run()


# ---------------------------------------------------------------------------
# Graceful shutdown
# ---------------------------------------------------------------------------

_shutdown_event: asyncio.Event | None = None


def _handle_signal(signum: int, loop: asyncio.AbstractEventLoop) -> None:
    sig_name = signal.Signals(signum).name
    logger.info("Received signal %s — initiating graceful shutdown…", sig_name)
    if _shutdown_event is not None:
        loop.call_soon_threadsafe(_shutdown_event.set)
    # Ask Uvicorn to stop accepting new connections
    if _uvicorn_server is not None:
        _uvicorn_server.should_exit = True


# ---------------------------------------------------------------------------
# Main coroutine
# ---------------------------------------------------------------------------


async def main() -> None:
    global _shutdown_event
    _shutdown_event = asyncio.Event()

    loop = asyncio.get_running_loop()

    # Register OS signals
    for sig in (signal.SIGTERM, signal.SIGINT):
        loop.add_signal_handler(sig, _handle_signal, sig, loop)

    # Start the HTTP server in a background daemon thread
    api_thread = threading.Thread(target=run_api, daemon=True, name="uvicorn-api")
    api_thread.start()
    logger.info("API server thread started on port %d", settings.metrics_port)

    # Run the Kafka consumer concurrently with the shutdown watcher
    consumer_task = asyncio.create_task(consume_events(), name="kafka-consumer")
    shutdown_task = asyncio.create_task(_shutdown_event.wait(), name="shutdown-watcher")

    done, pending = await asyncio.wait(
        {consumer_task, shutdown_task},
        return_when=asyncio.FIRST_COMPLETED,
    )

    # Cancel whatever is still running
    for task in pending:
        task.cancel()
        try:
            await task
        except asyncio.CancelledError:
            pass

    # Propagate consumer exceptions (so the process exits non-zero)
    if consumer_task in done and not consumer_task.cancelled():
        exc = consumer_task.exception()
        if exc is not None:
            logger.exception("Consumer exited with error: %s", exc)
            sys.exit(1)

    # Dispose the SQLAlchemy engine to release all pooled DB connections
    try:
        from db.session import engine
        await engine.dispose()
        logger.info("Database engine disposed — all connections released.")
    except Exception as exc:
        logger.warning("Error disposing database engine: %s", exc)

    logger.info("Ingestion worker shut down cleanly.")


# ---------------------------------------------------------------------------
# Entry point
# ---------------------------------------------------------------------------

if __name__ == "__main__":
    asyncio.run(main())
