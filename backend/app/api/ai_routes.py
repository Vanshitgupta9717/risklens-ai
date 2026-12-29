import json
from threading import BoundedSemaphore
from typing import Annotated
from uuid import UUID, uuid4

from fastapi import APIRouter, Depends, Form, HTTPException, Query, UploadFile
from sqlalchemy import delete, func, select
from sqlalchemy.orm import Session

from app.ai.config import AISettings, get_ai_settings
from app.ai.embeddings import embedding_fingerprint
from app.ai.ingestion import IngestionError, create_document, index_document
from app.database.session import get_db, get_write_db
from app.models.entities import AuditEvent, ChatMessage, PolicyChunk, PolicyDocument
from app.schemas.ai import AIStatus, ChatRequest, ChatResponse
from app.schemas.responses import PolicyOut
from app.security import authorize

# Bound expensive AI snapshots per worker; reject instead of accumulating a queue.
_ai_slots = BoundedSemaphore(2)


def ai_capacity():
    if not _ai_slots.acquire(blocking=False):
        raise HTTPException(
            429, "AI service is busy. Try again shortly.", headers={"Retry-After": "5"}
        )
    try:
        yield
    finally:
        _ai_slots.release()


router = APIRouter(
    prefix="/api", tags=["AI and policy retrieval"], dependencies=[Depends(authorize)]
)
DB = Annotated[Session, Depends(get_db)]
WriteDB = Annotated[Session, Depends(get_write_db)]
Config = Annotated[AISettings, Depends(get_ai_settings)]


@router.post(
    "/policies/upload",
    response_model=PolicyOut,
    status_code=201,
    dependencies=[Depends(ai_capacity)],
)
def upload_policy(
    db: DB,
    config: Config,
    file: UploadFile,
    category: str = Form("Organizational policy", min_length=1, max_length=100),
):
    if not file.filename or not file.filename.lower().endswith((".pdf", ".txt", ".md")):
        raise HTTPException(415, "Only PDF, TXT and Markdown policies are supported")
    try:
        content = file.file.read(config.max_policy_bytes + 1)
    finally:
        file.file.close()
    if len(content) > config.max_policy_bytes:
        raise HTTPException(413, "Policy exceeds the configured file-size limit")
    try:
        policy = create_document(db, file.filename, content, category.strip(), config)
        result = index_document(db, policy.document_id, config)
    except IngestionError as error:
        db.rollback()
        raise HTTPException(422, str(error)) from error
    if result is None:
        raise HTTPException(409, "Document was deleted during indexing")
    return result


@router.post(
    "/policies/{document_id}/index", response_model=PolicyOut, dependencies=[Depends(ai_capacity)]
)
def reindex_policy(document_id: str, db: DB, config: Config):
    try:
        result = index_document(db, document_id, config)
    except IngestionError as error:
        db.rollback()
        raise HTTPException(422, str(error)) from error
    if result is None:
        raise HTTPException(404, "Policy not found")
    return result


@router.delete("/policies/{document_id}", status_code=204)
def delete_policy(document_id: str, db: WriteDB):
    policy = db.get(PolicyDocument, document_id)
    if not policy:
        raise HTTPException(404, "Policy not found")
    db.execute(delete(PolicyChunk).where(PolicyChunk.document_id == document_id))
    db.delete(policy)
    db.add(AuditEvent(action="policy.deleted", details={"document_id": document_id}))
    db.commit()


@router.get("/ai/status", response_model=AIStatus)
def ai_status(db: DB, config: Config):
    fingerprint = embedding_fingerprint(config)
    chunks = (
        db.scalar(
            select(func.count())
            .select_from(PolicyChunk)
            .join(PolicyDocument)
            .where(
                PolicyDocument.indexing_status == "Indexed",
                PolicyChunk.embedding_fingerprint == fingerprint,
            )
        )
        or 0
    )
    documents = (
        db.scalar(
            select(func.count(func.distinct(PolicyChunk.document_id)))
            .join(PolicyDocument)
            .where(
                PolicyDocument.indexing_status == "Indexed",
                PolicyChunk.embedding_fingerprint == fingerprint,
            )
        )
        or 0
    )
    stale = (
        db.scalar(
            select(func.count())
            .select_from(PolicyChunk)
            .where(
                PolicyChunk.embedding_fingerprint.is_not(None),
                PolicyChunk.embedding_fingerprint != fingerprint,
            )
        )
        or 0
    )
    configured = config.llm_provider == "ollama" or (
        config.llm_provider == "openai" and bool(config.openai_api_key)
    )
    return AIStatus(
        llm_provider=config.llm_provider,
        llm_model=config.llm_model if configured else None,
        generation_configured=configured,
        embedding_provider=config.embedding_provider,
        embedding_model="word-bigram-hash-v2"
        if config.embedding_provider == "local_hash"
        else config.embedding_model,
        indexed_documents=documents,
        indexed_chunks=chunks,
        stale_chunks=stale,
        notice="Configuration is not a live provider health check. Local hash embeddings measure lexical overlap, not neural semantic similarity. Changed embedding settings require reindexing.",
    )


@router.post("/chat", response_model=ChatResponse, dependencies=[Depends(ai_capacity)])
def chat(payload: ChatRequest, db: DB, config: Config):
    from app.ai.workflow import build_workflow

    conversation_id = payload.conversation_id or uuid4()
    graph = build_workflow(db, config)
    result = graph.invoke(
        {"question": payload.question, "conversation_id": conversation_id, "workflow_steps": []},
        {"recursion_limit": 12},
    )["response"]
    # History is for display, not injected into retrieval/generation. Previous
    # assistant content cannot reintroduce a deleted document into a new answer.
    db.add(ChatMessage(conversation_id=str(conversation_id), role="user", content=payload.question))
    db.add(
        ChatMessage(
            conversation_id=str(conversation_id),
            role="assistant",
            content=result.model_dump_json(),
            sources=[source.model_dump() for source in result.sources],
        )
    )
    db.commit()
    return result


@router.get("/chat/history", response_model=list[ChatResponse])
def chat_history(conversation_id: UUID, db: DB, limit: int = Query(50, ge=1, le=100)):
    messages = list(
        db.scalars(
            select(ChatMessage)
            .where(
                ChatMessage.conversation_id == str(conversation_id), ChatMessage.role == "assistant"
            )
            .order_by(ChatMessage.id.desc())
            .limit(limit)
        )
    )
    result = []
    valid_ids = set(db.scalars(select(PolicyDocument.document_id)))
    for message in reversed(messages):
        response = ChatResponse.model_validate(json.loads(message.content))
        # Historical answers remain audit evidence, but deleted source text is
        # removed from returned history to avoid serving a stale policy excerpt.
        if any(source.document_id not in valid_ids for source in response.sources):
            response = response.model_copy(
                update={
                    "answer": "This historical response referenced a deleted policy. Ask again using the current library.",
                    "sources": [],
                    "claims": [],
                    "ai_generated": False,
                    "mode": "insufficient",
                    "notice": "Historical source removed.",
                }
            )
        result.append(response)
    return result
