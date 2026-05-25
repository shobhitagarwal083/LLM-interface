from pydantic_settings import BaseSettings


class Settings(BaseSettings):
    openai_api_key: str = ""
    anthropic_api_key: str = ""
    google_api_key: str = ""
    openrouter_api_key: str = ""
    default_provider: str = "openai"
    default_model: str = "gpt-4.1"
    database_url: str = "postgresql+asyncpg://llm:llmpass@postgres:5432/llmdb"
    kafka_bootstrap_servers: str = "redpanda:9092"
    kafka_topic: str = "llm-logs"
    store_raw_content: bool = True
    pii_redaction_enabled: bool = True
    cors_origins: list[str] = ["http://localhost:3000"]

    class Config:
        env_file = ".env"


settings = Settings()
