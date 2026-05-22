"""
main.py — FastAPI application entry point for the LLM Inference Platform chat-api.

Startup order:
  1. Lifespan: initialise Kafka producer, verify DB connectivity
  2. CORS middleware
  3. Routers: health, conversations, chat
  4. Global exception handlers

Environment:
  All configuration is sourced from config.py (pydantic-settings / .env file).
"""
import logging
import uuid
from contextlib import asynccontextmanager
from typing import AsyncGenerator

from fastapi import FastAPI, Request, status
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse

from config import settings
from routers import chat, conversations, health
from sdk.logger import LLMLogger

# ──────────────────────────────────────────────────────────────────────────────
# Logging
# ──────────────────────────────────────────────────────────────────────────────

logging.basicConfig(
    level=logging.INFO,
    format="%(asctime)s  %(levelname)-8s  %(name)s  %(message)s",
    datefmt="%Y-%m-%dT%H:%M:%SZ",
)
logger = logging.getLogger(__name__)


# ──────────────────────────────────────────────────────────────────────────────
# Lifespan
# ──────────────────────────────────────────────────────────────────────────────


@asynccontextmanager
async def lifespan(app: FastAPI) -> AsyncGenerator[None, None]:
    """
    Application lifespan handler.

    On startup:
      - Initialise the shared Kafka producer (aiokafka).
      - Verify database engine can connect (optional warm-up ping).

    On shutdown:
      - Gracefully drain and close the Kafka producer.
      - Dispose SQLAlchemy async engine connection pool.
    """
    logger.info("=== chat-api starting up ===")

    # ── Kafka producer init ────────────────────────────────────────────────
    try:
        await LLMLogger.get_producer()
        logger.info("Kafka producer ready (brokers=%s)", settings.kafka_bootstrap_servers)
    except Exception as exc:
        logger.warning(
            "Kafka producer init failed: %s — continuing without Kafka. "
            "Logs will use HTTP fallback.",
            exc,
        )

    # ── Database warm-up ping ──────────────────────────────────────────────
    try:
        from db.session import engine
        async with engine.connect() as conn:
            from sqlalchemy import text
            await conn.execute(text("SELECT 1"))
        logger.info("Database connection verified.")
    except Exception as exc:
        logger.warning("Database connectivity check failed: %s", exc)

    # ── Hand control to the application ───────────────────────────────────
    yield

    # ── Shutdown ───────────────────────────────────────────────────────────
    logger.info("=== chat-api shutting down ===")

    try:
        await LLMLogger.close_producer()
        logger.info("Kafka producer closed.")
    except Exception as exc:
        logger.warning("Error closing Kafka producer: %s", exc)

    try:
        from db.session import engine
        await engine.dispose()
        logger.info("Database engine disposed.")
    except Exception as exc:
        logger.warning("Error disposing database engine: %s", exc)


# ──────────────────────────────────────────────────────────────────────────────
# Application factory
# ──────────────────────────────────────────────────────────────────────────────


app = FastAPI(
    title="LLM Inference Platform — Chat API",
    description=(
        "Multi-provider LLM chat service with SSE streaming, "
        "session management, PII redaction, and Kafka-based observability."
    ),
    version="1.0.0",
    docs_url="/docs",
    redoc_url="/redoc",
    openapi_url="/openapi.json",
    lifespan=lifespan,
    contact={
        "name": "Platform Engineering",
        "email": "platform@example.com",
    },
    license_info={
        "name": "MIT",
    },
)


# ──────────────────────────────────────────────────────────────────────────────
# Middleware
# ──────────────────────────────────────────────────────────────────────────────


app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.cors_origins,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


# ──────────────────────────────────────────────────────────────────────────────
# Request ID middleware (inject X-Request-ID into every response)
# ──────────────────────────────────────────────────────────────────────────────


@app.middleware("http")
async def request_id_middleware(request: Request, call_next):
    request_id = request.headers.get("X-Request-ID", str(uuid.uuid4()))
    response = await call_next(request)
    response.headers["X-Request-ID"] = request_id
    return response


# ──────────────────────────────────────────────────────────────────────────────
# Global exception handlers
# ──────────────────────────────────────────────────────────────────────────────


@app.exception_handler(ValueError)
async def value_error_handler(request: Request, exc: ValueError) -> JSONResponse:
    logger.warning("ValueError on %s: %s", request.url.path, exc)
    return JSONResponse(
        status_code=status.HTTP_400_BAD_REQUEST,
        content={"detail": str(exc), "error_type": "ValueError"},
    )


@app.exception_handler(RuntimeError)
async def runtime_error_handler(request: Request, exc: RuntimeError) -> JSONResponse:
    logger.error("RuntimeError on %s: %s", request.url.path, exc)
    return JSONResponse(
        status_code=status.HTTP_502_BAD_GATEWAY,
        content={"detail": str(exc), "error_type": "RuntimeError"},
    )


@app.exception_handler(Exception)
async def generic_exception_handler(request: Request, exc: Exception) -> JSONResponse:
    logger.exception("Unhandled exception on %s: %s", request.url.path, exc)
    return JSONResponse(
        status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
        content={
            "detail": "An unexpected error occurred. Please try again later.",
            "error_type": type(exc).__name__,
        },
    )


# ──────────────────────────────────────────────────────────────────────────────
# Routers
# ──────────────────────────────────────────────────────────────────────────────

app.include_router(health.router)
app.include_router(conversations.router)
app.include_router(chat.router)


# ──────────────────────────────────────────────────────────────────────────────
# Root redirect
# ──────────────────────────────────────────────────────────────────────────────


@app.get("/", include_in_schema=False)
async def root() -> dict:
    return {
        "service": "LLM Inference Platform — Chat API",
        "version": "1.0.0",
        "docs": "/docs",
        "health": "/health",
        "metrics": "/metrics",
    }
