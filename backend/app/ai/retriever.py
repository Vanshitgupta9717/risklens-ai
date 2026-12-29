"""A small LangChain retriever backed by a real FAISS index; no pickle files."""

from typing import Any

import faiss
import numpy as np
from langchain_core.callbacks import CallbackManagerForRetrieverRun
from langchain_core.documents import Document
from langchain_core.embeddings import Embeddings
from langchain_core.retrievers import BaseRetriever
from pydantic import ConfigDict
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.ai.config import AISettings
from app.ai.embeddings import embedding_fingerprint, get_embeddings
from app.models.entities import PolicyChunk, PolicyDocument
from app.schemas.ai import SourceReference


class PolicyRetriever(BaseRetriever):
    model_config = ConfigDict(arbitrary_types_allowed=True)
    index: Any
    documents: list[Document]
    embeddings: Embeddings
    top_k: int
    min_similarity: float

    def _get_relevant_documents(
        self, query: str, *, run_manager: CallbackManagerForRetrieverRun
    ) -> list[Document]:
        vector = np.asarray([self.embeddings.embed_query(query)], dtype=np.float32)
        if vector.shape != (1, self.index.d) or not np.isfinite(vector).all():
            raise ValueError("Query embedding is incompatible with the current index")
        if np.linalg.norm(vector) == 0:
            return []
        faiss.normalize_L2(vector)
        scores, indices = self.index.search(vector, min(self.top_k, len(self.documents)))
        results = []
        for score, index in zip(scores[0], indices[0], strict=True):
            if index < 0 or score < self.min_similarity:
                continue
            document = self.documents[int(index)]
            results.append(
                Document(
                    page_content=document.page_content,
                    metadata={**document.metadata, "similarity": round(float(score), 4)},
                )
            )
        return results


def retrieve(db: Session, question: str, config: AISettings) -> list[SourceReference]:
    rows = db.execute(
        select(PolicyChunk, PolicyDocument.name)
        .join(PolicyDocument)
        .where(
            PolicyDocument.indexing_status == "Indexed",
            PolicyChunk.embedding_fingerprint == embedding_fingerprint(config),
        )
        .order_by(PolicyChunk.document_id, PolicyChunk.chunk_index)
    ).yield_per(64)
    index = None
    documents = []
    for batch in rows.partitions(64):
        if len(documents) + len(batch) > config.max_corpus_chunks:
            raise ValueError("Policy library exceeds configured chunk limit")
        matrix = np.asarray([chunk.embedding for chunk, _ in batch], dtype=np.float32)
        if matrix.ndim != 2 or not np.isfinite(matrix).all():
            raise ValueError("Stored embeddings are invalid; reindex the policy library")
        faiss.normalize_L2(matrix)
        if index is None:
            index = faiss.IndexFlatIP(matrix.shape[1])
        index.add(matrix)
        documents.extend(
            [
                Document(
                    page_content=chunk.content,
                    metadata={
                        "document_id": chunk.document_id,
                        "document_name": name,
                        "chunk_id": chunk.chunk_id,
                        "page_number": chunk.page_number,
                        "section": chunk.section,
                    },
                )
                for chunk, name in batch
            ]
        )
    if index is None:
        return []
    # Rebuilding this bounded snapshot uses existing vectors, not an embedding API.
    # Every request reads current rows, so deletion is effective without cache invalidation.
    retriever = PolicyRetriever(
        index=index,
        documents=documents,
        embeddings=get_embeddings(config),
        top_k=config.retrieval_top_k,
        min_similarity=config.retrieval_min_similarity,
    )
    return [
        SourceReference(source_id=f"S{number}", excerpt=doc.page_content, **doc.metadata)
        for number, doc in enumerate(retriever.invoke(question), start=1)
    ]


def sources_still_current(db: Session, sources: list[SourceReference]) -> bool:
    db.expire_all()
    for source in sources:
        chunk = db.get(PolicyChunk, source.chunk_id)
        document = db.get(PolicyDocument, source.document_id)
        if (
            not chunk
            or not document
            or document.indexing_status != "Indexed"
            or chunk.document_id != source.document_id
            or chunk.content != source.excerpt
        ):
            return False
    return True
