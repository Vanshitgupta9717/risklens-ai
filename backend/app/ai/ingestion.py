"""Extract bounded text, split it, preserve metadata, then index atomically."""

import io
import logging
import re
import unicodedata
from pathlib import PurePosixPath
from uuid import NAMESPACE_URL, uuid4, uuid5

import numpy as np
from langchain_core.documents import Document
from sqlalchemy import func, select, text
from sqlalchemy.orm import Session

from app.ai.config import AISettings
from app.ai.embeddings import embedding_fingerprint, get_embeddings
from app.models.entities import AuditEvent, PolicyChunk, PolicyDocument

logger = logging.getLogger("risklens.ai")


class IngestionError(ValueError):
    pass


def clean_text(value: str) -> str:
    value = unicodedata.normalize("NFKC", value).replace("\x00", "")
    value = re.sub(r"[^\S\n]+", " ", value)
    return re.sub(r"\n{3,}", "\n\n", value).strip()


def extract_pages(
    filename: str, content: bytes, config: AISettings
) -> list[tuple[int | None, str]]:
    if len(content) > config.max_policy_bytes:
        raise IngestionError(f"Policy exceeds the {config.max_policy_bytes:,}-byte upload limit")
    suffix = PurePosixPath(filename.replace("\\", "/")).suffix.lower()
    if suffix not in {".pdf", ".txt", ".md"}:
        raise IngestionError("Only PDF, UTF-8 TXT and Markdown files are supported")
    try:
        if suffix == ".pdf":
            if not content.startswith(b"%PDF-"):
                raise IngestionError("File is not a valid PDF")
            from pypdf import PdfReader

            reader = PdfReader(io.BytesIO(content))
            if reader.is_encrypted:
                raise IngestionError(
                    "Encrypted PDFs are not supported; upload an unlocked fictional policy"
                )
            if len(reader.pages) > config.max_policy_pages:
                raise IngestionError(f"PDF exceeds {config.max_policy_pages} pages")
            pages, total = [], 0
            for number, page in enumerate(reader.pages, start=1):
                value = clean_text(page.extract_text() or "")
                total += len(value)
                if total > config.max_policy_characters:
                    raise IngestionError(
                        "Extracted policy text exceeds the configured character limit"
                    )
                if value:
                    pages.append((number, value))
        else:
            decoded = content.decode("utf-8-sig")
            if "\x00" in decoded:
                raise IngestionError("Text policies must not contain NUL bytes")
            pages = [(None, clean_text(decoded))]
    except IngestionError:
        raise
    except Exception as error:
        # Do not disclose parser internals or paths in HTTP responses.
        raise IngestionError(
            "Could not extract policy text. Use a readable PDF or UTF-8 text file."
        ) from error
    if sum(len(value) for _, value in pages) > config.max_policy_characters:
        raise IngestionError("Extracted policy text exceeds the configured character limit")
    if not pages or not any(value.strip() for _, value in pages):
        raise IngestionError("No readable text found. Scanned PDFs need OCR before upload.")
    return pages


def split_pages(
    document_id: str, name: str, pages: list[tuple[int | None, str]], config: AISettings
) -> list[PolicyChunk]:
    from langchain_text_splitters import MarkdownHeaderTextSplitter, RecursiveCharacterTextSplitter

    splitter = RecursiveCharacterTextSplitter(
        chunk_size=config.chunk_size, chunk_overlap=config.chunk_overlap, add_start_index=True
    )
    markdown = MarkdownHeaderTextSplitter(
        headers_to_split_on=[("#", "title"), ("##", "section"), ("###", "subsection")],
        strip_headers=False,
    )
    result = []
    for page_number, page_text in pages:
        sections = markdown.split_text(page_text) or [Document(page_content=page_text)]
        for section in sections:
            for chunk in splitter.split_documents([section]):
                index = len(result)
                result.append(
                    PolicyChunk(
                        chunk_id=uuid5(NAMESPACE_URL, f"{document_id}:{index}").hex,
                        document_id=document_id,
                        chunk_index=index,
                        page_number=page_number,
                        section=chunk.metadata.get("subsection")
                        or chunk.metadata.get("section")
                        or chunk.metadata.get("title"),
                        content=chunk.page_content,
                        embedding=None,
                        embedding_fingerprint=None,
                    )
                )
    return result


def create_document(
    db: Session, filename: str, content: bytes, category: str, config: AISettings
) -> PolicyDocument:
    pages = extract_pages(filename, content, config)
    name = PurePosixPath(filename.replace("\\", "/")).name[:200]
    document_id = uuid4().hex
    chunks = split_pages(document_id, name, pages, config)
    if db.get_bind().dialect.name == "sqlite":
        db.execute(text("BEGIN IMMEDIATE"))
    existing = db.scalar(select(func.count()).select_from(PolicyChunk)) or 0
    if existing + len(chunks) > config.max_corpus_chunks:
        raise IngestionError(
            "Policy library chunk limit reached. Delete unused policies before uploading more."
        )
    document = PolicyDocument(
        document_id=document_id,
        name=name,
        category=category,
        content="\n\n".join(value for _, value in pages),
        size_bytes=len(content),
        indexing_status="Pending",
        chunk_count=0,
    )
    db.add(document)
    db.flush()
    db.add_all(chunks)
    db.add(
        AuditEvent(
            action="policy.uploaded", details={"document_id": document_id, "chunks": len(chunks)}
        )
    )
    db.commit()
    return document


def index_document(db: Session, document_id: str, config: AISettings) -> PolicyDocument | None:
    db.commit()  # Do not hold SQLite's writer while calling an embedding service.
    document = db.get(PolicyDocument, document_id)
    if not document:
        return None
    chunks = list(
        db.scalars(
            select(PolicyChunk)
            .where(PolicyChunk.document_id == document_id)
            .order_by(PolicyChunk.chunk_index)
        )
    )
    # Sample policies from the previous phase are split lazily on their first index.
    if not chunks:
        chunks = split_pages(document_id, document.name, [(None, document.content)], config)
        count = db.scalar(select(func.count()).select_from(PolicyChunk)) or 0
        if count + len(chunks) > config.max_corpus_chunks:
            raise IngestionError("Policy library chunk limit reached")
        db.add_all(chunks)
    document.indexing_status = "Indexing"
    document.indexing_error = None
    document.chunk_count = 0
    db.commit()
    ids = [chunk.chunk_id for chunk in chunks]
    try:
        vectors = get_embeddings(config).embed_documents(
            [f"{document.name}\n{chunk.content}" for chunk in chunks]
        )
        matrix = np.asarray(vectors, dtype=np.float32)
        if (
            matrix.ndim != 2
            or matrix.shape[0] != len(chunks)
            or not (1 <= matrix.shape[1] <= 16384)
            or not np.isfinite(matrix).all()
            or (np.linalg.norm(matrix, axis=1) == 0).any()
        ):
            raise ValueError("Embedding service returned invalid vectors")
        fingerprint = embedding_fingerprint(config)
    except Exception as error:
        logger.warning("Policy indexing failed (%s)", type(error).__name__)
        db.expire_all()
        document = db.get(PolicyDocument, document_id)
        if document:
            document.indexing_status = "Failed"
            document.indexing_error = "Embedding provider unavailable or returned invalid data. Check server configuration and retry indexing."
            db.add(AuditEvent(action="policy.index_failed", details={"document_id": document_id}))
            db.commit()
        return document
    if db.get_bind().dialect.name == "sqlite":
        db.execute(text("BEGIN IMMEDIATE"))
    db.expire_all()
    document = db.get(PolicyDocument, document_id)
    if not document:
        db.rollback()
        return None
    current = {
        chunk.chunk_id: chunk
        for chunk in db.scalars(select(PolicyChunk).where(PolicyChunk.document_id == document_id))
    }
    if set(current) != set(ids):
        db.rollback()
        raise IngestionError("Policy changed during indexing; retry")
    for chunk_id, vector in zip(ids, vectors, strict=True):
        current[chunk_id].embedding = vector
        current[chunk_id].embedding_fingerprint = fingerprint
    document.indexing_status = "Indexed"
    document.indexing_error = None
    document.chunk_count = len(chunks)
    db.add(
        AuditEvent(
            action="policy.indexed",
            details={
                "document_id": document_id,
                "chunks": len(chunks),
                "provider": config.embedding_provider,
            },
        )
    )
    db.commit()
    return document
