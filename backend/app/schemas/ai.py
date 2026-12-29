from typing import Literal
from uuid import UUID

from pydantic import BaseModel, ConfigDict, Field


class ChatRequest(BaseModel):
    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)
    question: str = Field(min_length=3, max_length=2000)
    conversation_id: UUID | None = None


class SourceReference(BaseModel):
    source_id: str
    document_id: str
    document_name: str
    chunk_id: str
    page_number: int | None
    section: str | None
    excerpt: str
    similarity: float


class GroundedClaim(BaseModel):
    model_config = ConfigDict(extra="forbid")
    section: Literal["Executive summary", "Relevant policy", "Recommended control"]
    text: str = Field(min_length=1, max_length=1200)
    source_id: str = Field(min_length=1, max_length=10)
    supporting_quote: str = Field(min_length=15, max_length=2000)


class GeneratedResponse(BaseModel):
    model_config = ConfigDict(extra="forbid")
    insufficient_information: bool
    claims: list[GroundedClaim] = Field(max_length=6)


class ChatResponse(BaseModel):
    conversation_id: UUID
    question: str
    request_type: Literal["policy", "transaction", "risk_summary", "insufficient"]
    mode: Literal["generated", "evidence", "insufficient"]
    ai_generated: bool
    answer: str
    notice: str | None
    claims: list[GroundedClaim]
    sources: list[SourceReference]
    facts: dict
    workflow_steps: list[str]


class AIStatus(BaseModel):
    llm_provider: str
    llm_model: str | None
    generation_configured: bool
    embedding_provider: str
    embedding_model: str
    indexed_documents: int
    indexed_chunks: int
    stale_chunks: int
    notice: str
