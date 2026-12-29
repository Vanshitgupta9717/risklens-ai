"""LangChain embedding interfaces, with a genuine offline lexical baseline."""

import hashlib
import json
import re

from langchain_core.embeddings import Embeddings

from app.ai.config import AISettings


class LocalHashEmbeddings(Embeddings):
    """L2-normalized word/bigram vectors; lexical similarity, not a neural model."""

    def __init__(self, dimensions: int = 4096):
        from sklearn.feature_extraction.text import HashingVectorizer

        self.vectorizer = HashingVectorizer(
            n_features=dimensions,
            alternate_sign=False,
            norm="l2",
            ngram_range=(1, 2),
            stop_words="english",
            preprocessor=self.normalize,
        )

    @staticmethod
    def normalize(text: str) -> str:
        # Align comma-formatted INR amounts without inventing semantic synonyms.
        value = re.sub(r"(?<=\d),(?=\d)", "", text.lower())
        vocabulary = {
            "vendors": "vendor",
            "supplier": "vendor",
            "suppliers": "vendor",
            "approvals": "approval",
            "purchases": "purchase",
            "payments": "payment",
            "documents": "document",
            "policies": "policy",
        }
        return re.sub(
            r"\b[a-z]+\b", lambda match: vocabulary.get(match.group(), match.group()), value
        )

    def embed_documents(self, texts: list[str]) -> list[list[float]]:
        return self.vectorizer.transform(texts).toarray().tolist()

    def embed_query(self, text: str) -> list[float]:
        return self.embed_documents([text])[0]


def embedding_fingerprint(config: AISettings) -> str:
    payload = {
        "provider": config.embedding_provider,
        "model": "word-bigram-hash-v2"
        if config.embedding_provider == "local_hash"
        else config.embedding_model,
        "dimensions": config.local_embedding_dimensions
        if config.embedding_provider == "local_hash"
        else None,
        "base_url": config.openai_base_url
        if config.embedding_provider == "openai"
        else config.ollama_base_url
        if config.embedding_provider == "ollama"
        else None,
    }
    return hashlib.sha256(json.dumps(payload, sort_keys=True).encode()).hexdigest()


def get_embeddings(config: AISettings) -> Embeddings:
    if config.embedding_provider == "local_hash":
        return LocalHashEmbeddings(config.local_embedding_dimensions)
    if config.embedding_provider == "openai":
        from langchain_openai import OpenAIEmbeddings

        if not config.openai_api_key:
            raise ValueError("OpenAI embeddings require a server-side OPENAI_API_KEY")
        return OpenAIEmbeddings(
            model=config.embedding_model,
            api_key=config.openai_api_key,
            base_url=config.openai_base_url,
            request_timeout=config.ai_timeout_seconds,
            max_retries=0,
        )
    from langchain_ollama import OllamaEmbeddings

    return OllamaEmbeddings(
        model=config.embedding_model,
        base_url=config.ollama_base_url,
        client_kwargs={"timeout": config.ai_timeout_seconds},
    )
