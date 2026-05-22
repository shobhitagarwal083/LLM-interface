from pydantic_settings import BaseSettings


class Settings(BaseSettings):
    database_url: str = "postgresql+asyncpg://llm:llmpass@postgres:5432/llmdb"
    kafka_bootstrap_servers: str = "redpanda:9092"
    kafka_topic: str = "llm-logs"
    kafka_group_id: str = "ingestion-workers"
    kafka_auto_offset_reset: str = "earliest"
    batch_size: int = 10
    max_retries: int = 3
    retry_delay_seconds: float = 1.0
    metrics_port: int = 8001

    class Config:
        env_file = ".env"


settings = Settings()
