# System Architecture & Engineering Deep Dive

This document provides a comprehensive, deep-dive analysis of the LLM Inference Platform's architecture. It expands upon the concepts introduced in the `README.md` and details the specific engineering decisions, tradeoffs, and resilience strategies implemented to meet the rigorous demands of production LLM observability.

---

## 1. Executive Summary

The platform is engineered as an **event-driven, microservices-oriented distributed system**. 

The core philosophy of this architecture is **zero-overhead observability**. LLM API calls are inherently slow (high TTFB, network latency, token generation time). Adding synchronous database writes or heavy metric aggregations in the critical path of the user's chat stream is an anti-pattern. 

To solve this, the architecture strictly decouples the *user-facing streaming interaction* from the *telemetry and ingestion pipeline* via a high-throughput message broker (Redpanda/Kafka).

---

## 2. System Topology

```mermaid
graph TD
    UI[Next.js Frontend] -->|SSE Stream| API[FastAPI Chat API]
    
    subgraph Synchronous Path
        API <-->|REST/SSE| LLM[OpenAI / Anthropic / Gemini]
    end

    subgraph Asynchronous Observability Path
        API -->|Fire-and-Forget Produce| Kafka[Redpanda Topic: llm-logs]
        Kafka -->|Consume & Ack| Worker[Python Ingestion Worker]
        Worker -->|Batch Upsert| DB[(PostgreSQL 16)]
        
        API -.->|Exposes /metrics| Prom[Prometheus]
        Worker -.->|Exposes /metrics| Prom
        Prom --> Grafana[Grafana Dashboards]
    end
    
    subgraph Data Governance
        API --> PII[Presidio Redactor]
    end
```

---

## 3. The Ingestion Flow: Step-by-Step

1. **User Request Initiation**: The Next.js client opens a Server-Sent Events (SSE) connection to `/chat/stream`.
2. **Context Hydration**: FastAPI queries PostgreSQL for the last `N` messages of the `session_id` to build the conversational context window.
3. **Provider Normalization**: The request is routed to the abstract `LLMProvider`, which standardizes the payload for OpenAI, Anthropic, or Gemini.
4. **Streaming & TTFB Tracking**: 
   - The SDK records a microsecond-precision `request_ts`.
   - Upon receiving the *first* chunk from the provider, `ttfb_ms` (Time To First Byte) is recorded.
   - Chunks are yielded immediately to the client via SSE.
5. **Token Auditing**: As chunks stream, the SDK intercepts an injected `__usage__` token (or calculates raw counts) to track exact input/output token expenditure.
6. **PII Redaction**: Once the stream completes, the raw input and a 200-character preview of the output are passed through Microsoft Presidio. Recognized entities (SSN, Email, Credit Cards) are mutated into `<ENTITY_TYPE>` masks.
7. **Event Emittance (The Handoff)**: The `LLMLogger` SDK constructs an `InferenceLog` payload and asynchronously produces it to the `llm-logs` Kafka topic. **This does not `await` acknowledgment from Kafka** in a way that blocks the final HTTP response closing.
8. **Worker Consumption**: The Ingestion Worker polls Kafka. It validates the raw JSON payload against a strict Pydantic schema.
9. **Persistence**: Valid payloads are written to the `inference_logs` table in Postgres. Invalid payloads or DB write failures (after retries) are routed to the `dead_letter_logs` table.

---

## 4. Deep Dive: Logging Strategy

### The "Decorator / Wrapper" Pattern
The `LLMLogger` is implemented as an agnostic wrapper. The business logic (`chat.py`) does not need to know *how* metrics are captured. It simply invokes `yield logger.log_stream()`. This inversion of control prevents telemetry logic from bleeding into feature logic.

### Fallback Mechanisms
If the Kafka broker is unreachable, the SDK degrades gracefully. It catches the `KafkaException` and falls back to standard `stderr` structured JSON logging. The user's chat experience is never interrupted by a telemetry failure.

### Prometheus vs. Kafka
- **Kafka** is used for *high-fidelity, discrete event storage*. Every single chat gets a row in the database with exact text previews, exact timestamps, and specific conversation IDs.
- **Prometheus** is used for *aggregate, time-series metrics*. Counters (`llm_requests_total`) and Histograms (`llm_latency_ms_bucket`) are incremented in real-time in memory and scraped every 15 seconds. This powers the Grafana dashboards without putting aggregation load on PostgreSQL.

---

## 5. Scaling Considerations & Bottlenecks

### 1. The Chat API (FastAPI)
- **Concurrency**: FastAPI uses Starlette and `asyncio`. Since LLM calls are heavily I/O bound, a single Uvicorn worker can easily sustain thousands of concurrent SSE connections.
- **Bottleneck**: Memory. Keeping thousands of concurrent streaming connections open consumes RAM. 
- **Scale Strategy**: Horizontally scale behind a stateless load balancer (e.g., NGINX / ALB).

### 2. The Message Broker (Redpanda)
- **Why Redpanda?**: It is a Kafka-compatible broker written in C++ that bypasses the JVM overhead. It operates efficiently in a single Docker container for this MVP but scales effortlessly to gigabytes per second.
- **Partitioning**: The topic `llm-logs` should be partitioned by `provider` or `session_id`. This ensures that logs for the same conversation are processed strictly in order by the ingestion worker.

### 3. The Ingestion Worker
- **Bottleneck**: Database write latency. Row-by-row inserts will choke under high throughput.
- **Scale Strategy**: The worker currently uses consumer groups. You can deploy `N` replicas of the ingestion worker. To optimize further, the worker should implement **Micro-batching** (buffering 500 messages or 1 second of data, whichever comes first, and executing a single `INSERT ... ON CONFLICT` bulk statement).

### 4. Database (PostgreSQL)
- **Why Postgres?**: For an MVP, Postgres is reliable, ACID-compliant, and supports `JSONB` for unstructured metadata (vital since LLM provider metadata schemas change frequently).
- **The Limits**: Postgres will struggle as `inference_logs` crosses 100M+ rows, especially for analytical `GROUP BY` queries over time intervals.
- **Future State**: Introduce **ClickHouse** or **Apache Pinot**. The Ingestion Worker would dual-write: relational/stateful data (`sessions`, `messages`) to Postgres, and immutable, high-volume event data (`inference_logs`) to ClickHouse for sub-second dashboard aggregations.

---

## 6. Failure Handling Assumptions & Resilience

The system operates under the assumption of **"Design for Failure."**

1. **Database Unavailability (Transient)**
   - The Ingestion Worker implements an exponential backoff retry mechanism (e.g., 1s, 2s, 4s). 
   - Because events sit in Kafka, if Postgres goes down for 10 minutes, the worker simply pauses committing offsets. No data is lost. Once Postgres recovers, the worker drains the backlog.

2. **Poison Pills (Malformed Payloads)**
   - If an LLM provider changes its response shape and the SDK emits a payload that fails Pydantic validation in the worker, the worker does *not* crash.
   - It wraps the raw bytes in an error envelope and inserts it into the `dead_letter_logs` table.
   - An engineer can later inspect the `dead_letter_logs`, fix the schema, and replay the events.

3. **Provider Rate Limiting (HTTP 429)**
   - Captured flawlessly. The SDK intercepts the HTTP exception from OpenAI/Anthropic, logs the `error_type` and `http_status=429`, pushes the metric to Prometheus, and forwards a clean SSE error event to the UI so the user knows what happened.

4. **Client Disconnects**
   - If a user closes their browser mid-generation, FastAPI raises an `asyncio.CancelledError`. The `LLMLogger` intercepts this, marks the status as `cancelled`, stores the tokens generated *up to that millisecond*, and cleanly closes the log.

---

## 7. Tradeoffs Made

1. **Redpanda/Kafka vs HTTP Webhooks**
   - *Tradeoff*: Kafka requires more infrastructure RAM and complexity than a simple HTTP webhook to an ingestion API.
   - *Why*: HTTP webhooks can block or timeout, causing backpressure on the Chat API. Kafka guarantees sub-millisecond produce times.

2. **Presidio Local Processing vs External API**
   - *Tradeoff*: Loading the spaCy NLP model for Presidio consumes ~300MB of RAM in the Chat API container.
   - *Why*: Sending raw PII to an external API for redaction introduces unacceptable latency and violates data residency compliance. In-memory processing is mandatory for security.

3. **Storing Raw vs. Redacted Content**
   - *Tradeoff*: We store both `content` (raw) and `content_redacted` in the `messages` table, doubling storage requirements for text.
   - *Why*: Redaction models are not 100% perfect. In highly regulated environments (healthcare/fintech), compliance requires an immutable audit trail of exactly what was sent/received, securely vaulted, while analytics teams require the PII-scrubbed column.
