from prometheus_client import Counter, Gauge, Histogram

# ──────────────────────────────────────────────────────────────────────────────
# Request / error counters
# ──────────────────────────────────────────────────────────────────────────────

llm_requests_total = Counter(
    "llm_requests_total",
    "Total number of LLM requests made",
    ["provider", "model", "status"],  # status: success | error | cancelled
)

llm_errors_total = Counter(
    "llm_errors_total",
    "Total number of LLM errors broken down by type",
    ["provider", "model", "error_type"],
)

# ──────────────────────────────────────────────────────────────────────────────
# Latency histograms
# ──────────────────────────────────────────────────────────────────────────────

llm_latency_ms = Histogram(
    "llm_latency_ms",
    "End-to-end LLM request latency in milliseconds",
    ["provider", "model"],
    buckets=[100, 250, 500, 1000, 2000, 5000, 10000, 30000],
)

llm_ttfb_ms = Histogram(
    "llm_ttfb_ms",
    "Time to first byte (first token) latency in milliseconds",
    ["provider", "model"],
    buckets=[50, 100, 250, 500, 1000, 2000, 5000],
)

# ──────────────────────────────────────────────────────────────────────────────
# Token counters
# ──────────────────────────────────────────────────────────────────────────────

llm_tokens_total = Counter(
    "llm_tokens_total",
    "Total tokens processed",
    ["provider", "model", "token_type"],  # token_type: input | output
)

# ──────────────────────────────────────────────────────────────────────────────
# Session gauge
# ──────────────────────────────────────────────────────────────────────────────

llm_active_sessions = Gauge(
    "llm_active_sessions",
    "Number of currently active chat sessions",
)
