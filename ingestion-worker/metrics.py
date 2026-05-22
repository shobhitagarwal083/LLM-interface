"""Prometheus metrics definitions for the ingestion worker."""

from prometheus_client import Counter, Gauge, Histogram

# ---------------------------------------------------------------------------
# Counters
# ---------------------------------------------------------------------------

ingestion_events_total = Counter(
    "ingestion_events_total",
    "Total Kafka events processed by the ingestion worker",
    ["status"],  # labels: success | error | dead_letter
)

ingestion_errors_total = Counter(
    "ingestion_errors_total",
    "Total ingestion errors broken down by error type",
    ["error_type"],  # labels: validation | db | unknown
)

dead_letter_total = Counter(
    "dead_letter_total",
    "Total events routed to the dead-letter table",
)

# ---------------------------------------------------------------------------
# Histograms
# ---------------------------------------------------------------------------

ingestion_latency_ms = Histogram(
    "ingestion_latency_ms",
    "End-to-end processing latency for a single Kafka event (milliseconds)",
    buckets=[1, 5, 10, 25, 50, 100, 250, 500, 1000, 2500],
)

db_write_latency_ms = Histogram(
    "db_write_latency_ms",
    "Time taken to persist a single inference log to PostgreSQL (milliseconds)",
    buckets=[1, 5, 10, 25, 50, 100, 250, 500],
)

# ---------------------------------------------------------------------------
# Gauges
# ---------------------------------------------------------------------------

kafka_consumer_lag = Gauge(
    "kafka_consumer_lag",
    "Estimated Kafka consumer lag (messages behind latest offset)",
)

retry_attempts_total = Counter(
    "retry_attempts_total",
    "Total retry attempts made during event processing",
)
