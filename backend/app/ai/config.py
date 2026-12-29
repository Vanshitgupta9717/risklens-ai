"""Server-only provider configuration. No client-supplied endpoints or credentials."""

from typing import Literal

from pydantic import Field, SecretStr, model_validator
from pydantic_settings import BaseSettings, SettingsConfigDict


class AISettings(BaseSettings):
    model_config = SettingsConfigDict(env_file=".env", extra="ignore")
    llm_provider: Literal["none", "openai", "ollama"] = "none"
    llm_model: str = "gpt-4.1-mini"
    openai_api_key: SecretStr | None = None
    openai_base_url: str | None = None
    ollama_base_url: str = "http://127.0.0.1:11434"
    embedding_provider: Literal["local_hash", "openai", "ollama"] = "local_hash"
    embedding_model: str = "text-embedding-3-small"
    local_embedding_dimensions: int = Field(default=4096, ge=256, le=16384)
    chunk_size: int = Field(default=800, ge=200, le=2000)
    chunk_overlap: int = Field(default=120, ge=0, le=500)
    retrieval_top_k: int = Field(default=5, ge=1, le=10)
    retrieval_min_similarity: float = Field(default=0.10, ge=0, le=1)
    ai_timeout_seconds: float = Field(default=30, gt=0, le=120)
    max_policy_bytes: int = Field(default=5 * 1024 * 1024, ge=1, le=20 * 1024 * 1024)
    max_policy_characters: int = Field(default=200000, ge=1000, le=1000000)
    max_policy_pages: int = Field(default=100, ge=1, le=500)
    max_corpus_chunks: int = Field(default=5000, ge=100, le=20000)

    @model_validator(mode="after")
    def valid_overlap(self):
        if self.chunk_overlap >= self.chunk_size:
            raise ValueError("CHUNK_OVERLAP must be smaller than CHUNK_SIZE")
        return self


ai_settings = AISettings()


def get_ai_settings() -> AISettings:
    return ai_settings
