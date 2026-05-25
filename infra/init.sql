-- ============================================================
-- LLM Inference Platform – PostgreSQL Schema
-- ============================================================

CREATE EXTENSION IF NOT EXISTS "pgcrypto";

-- ── Sessions ──────────────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS sessions (
    id              UUID        PRIMARY KEY DEFAULT gen_random_uuid(),
    created_at      TIMESTAMPTZ DEFAULT NOW(),
    updated_at      TIMESTAMPTZ DEFAULT NOW(),
    status          TEXT        DEFAULT 'active',
    provider        TEXT,
    model           TEXT,
    message_count   INT         DEFAULT 0,
    title           TEXT,
    metadata        JSONB       DEFAULT '{}'
);

-- ── Messages ──────────────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS messages (
    id               UUID        PRIMARY KEY DEFAULT gen_random_uuid(),
    session_id       UUID        REFERENCES sessions(id) ON DELETE CASCADE,
    role             TEXT        NOT NULL,
    content          TEXT        NOT NULL,
    content_redacted TEXT,
    created_at       TIMESTAMPTZ DEFAULT NOW(),
    sequence_num     INT         NOT NULL,
    token_count      INT,
    status           TEXT        NOT NULL DEFAULT 'completed'
);

-- ── Inference Logs ────────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS inference_logs (
    id                UUID        PRIMARY KEY DEFAULT gen_random_uuid(),
    session_id        UUID        REFERENCES sessions(id),
    message_id        UUID        REFERENCES messages(id),
    provider          TEXT        NOT NULL,
    model             TEXT        NOT NULL,
    request_ts        TIMESTAMPTZ NOT NULL,
    response_ts       TIMESTAMPTZ,
    total_latency_ms  DOUBLE PRECISION,
    ttfb_ms           DOUBLE PRECISION,
    input_tokens      INT,
    output_tokens     INT,
    total_tokens      INT,
    status            TEXT        NOT NULL,
    error_type        TEXT,
    error_message     TEXT,
    http_status       INT,
    input_preview     TEXT,
    output_preview    TEXT,
    raw_metadata      JSONB       DEFAULT '{}',
    created_at        TIMESTAMPTZ DEFAULT NOW()
);

-- ── Dead Letter Logs ──────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS dead_letter_logs (
    id              UUID        PRIMARY KEY DEFAULT gen_random_uuid(),
    raw_payload     JSONB       NOT NULL,
    error_message   TEXT,
    error_type      TEXT,
    kafka_topic     TEXT,
    kafka_partition INT,
    kafka_offset    BIGINT,
    retry_count     INT         DEFAULT 0,
    created_at      TIMESTAMPTZ DEFAULT NOW(),
    resolved        BOOLEAN     NOT NULL DEFAULT FALSE
);

-- ── Indexes ───────────────────────────────────────────────────────────────────
CREATE INDEX IF NOT EXISTS idx_inference_logs_session  ON inference_logs(session_id);
CREATE INDEX IF NOT EXISTS idx_inference_logs_created  ON inference_logs(created_at DESC);
CREATE INDEX IF NOT EXISTS idx_inference_logs_provider ON inference_logs(provider, model);
CREATE INDEX IF NOT EXISTS idx_messages_session        ON messages(session_id, sequence_num);
CREATE INDEX IF NOT EXISTS idx_sessions_status         ON sessions(status);
CREATE INDEX IF NOT EXISTS idx_sessions_created        ON sessions(created_at DESC);
