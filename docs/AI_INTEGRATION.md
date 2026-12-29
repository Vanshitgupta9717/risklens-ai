# Phase 3 — policy-grounded AI

The backend now implements document ingestion, embeddings, a FAISS-backed LangChain retriever, an explicit LangGraph workflow, configurable generation and source verification. The frontend Policy Library and AI Risk Assistant use those APIs. No credentials are required for the default evidence mode.

## Run and configure

Use the normal backend/frontend startup commands in the root README. Copy the new AI settings from `.env.example` to `backend/.env`, then restart FastAPI. The five fictional sample policies are automatically indexed on startup with the default local embedding provider. With an external embedding provider, index policies explicitly through the UI or API.

| Setting | Default | Meaning |
| --- | --- | --- |
| `LLM_PROVIDER` | `none` | none, openai, ollama |
| `LLM_MODEL` | `gpt-4.1-mini` | Provider model name; set to an installed model for Ollama |
| `OPENAI_API_KEY` | unset | Server-only credential for OpenAI chat/embeddings |
| `OPENAI_BASE_URL` | provider default | Optional trusted OpenAI-compatible server URL |
| `OLLAMA_BASE_URL` | `http://127.0.0.1:11434` | Trusted local Ollama endpoint |
| `EMBEDDING_PROVIDER` | `local_hash` | local_hash, openai, ollama |
| `EMBEDDING_MODEL` | `text-embedding-3-small` | Ignored for local_hash; use installed embedding model for Ollama |
| `LOCAL_EMBEDDING_DIMENSIONS` | 4096 | Local lexical vector size |
| `CHUNK_SIZE`, `CHUNK_OVERLAP` | 800, 120 | Character limits; overlap must be smaller than size |
| `RETRIEVAL_TOP_K` | 5 | Maximum retrieved chunks |
| `RETRIEVAL_MIN_SIMILARITY` | 0.10 | Minimum normalized cosine similarity; not answer confidence |
| `AI_TIMEOUT_SECONDS` | 30 | Provider request timeout; retries disabled for OpenAI |
| `MAX_POLICY_BYTES` | 5242880 | Five MiB content limit |
| `MAX_POLICY_CHARACTERS` | 200000 | Extracted text limit |
| `MAX_POLICY_PAGES` | 100 | PDF page limit |
| `MAX_CORPUS_CHUNKS` | 5000 | Bounded local corpus |

For generated answers, configure an actual provider and model. For example, set `LLM_PROVIDER=openai` and the server-side key, or set `LLM_PROVIDER=ollama` and a chat model already installed in your running Ollama service. Generation and embeddings are independently configurable: an OpenAI model can explain locally retrieved evidence without using external embeddings. Sending a query to an external provider transmits the current question, selected policy excerpts and applicable synthetic transaction facts to that provider.

Do not put keys in frontend environment variables. Browser requests cannot supply model credentials, provider endpoints or arbitrary tool configurations. `/api/ai/status` returns safe configuration metadata only; **configured does not mean live connectivity has been verified**.

## Embedding modes and tradeoffs

The default `LocalHashEmbeddings` implements LangChain's Embeddings interface with deterministic L2-normalized word/bigram feature hashing. It normalizes a small, explicit financial vocabulary (for example supplier/vendors to vendor, approvals to approval) and comma-formatted numbers. Document title and chunk text contribute to the vector. This is a real local vector representation and retrieval system, **not a neural semantic model**. It is useful without credentials, but can miss paraphrases and has hash collisions. Low similarity is a retrieval gate, not a calibrated measure of truth or answerability.

OpenAIEmbeddings and OllamaEmbeddings provide actual semantic-model integrations when configured. Switching provider, model, endpoint or local dimensionality changes a fingerprint. Incompatible stored vectors are excluded until policies are reindexed. The status endpoint reports stale chunks. Changing chunk parameters affects newly ingested or previously unchunked documents; existing documents retain their established chunk boundaries on reindex.

## Ingestion and persistence

1. Validate the PDF/TXT/MD extension, size and content. User filenames are reduced to a basename and used only as display metadata.
2. Decode UTF-8 text or extract PDF text with PyPDF. Preserve 1-based PDF page numbers. Reject encrypted, malformed, empty or image-only PDFs; OCR is not implemented.
3. Normalize Unicode and whitespace. Split Markdown headings and then apply LangChain's RecursiveCharacterTextSplitter, preserving section metadata and bounded overlap within each section/page.
4. Persist the policy and chunks in SQLite with generated identifiers. Raw uploaded files are not written to arbitrary paths or executed.
5. Generate vectors with the configured embedding adapter; verify count, dimensions, finiteness and nonzero norms.
6. Commit vectors and provider fingerprint atomically; mark the document Indexed. Failures remain explicitly Failed with a safe error message and a retry action. The policy upload still returns 201 when the document was saved but its indexing failed.

`policy_chunks` stores document ID, chunk ID, ordinal, section, page number, exact text, vector and embedding fingerprint. At retrieval time, current compatible vectors populate a real FAISS `IndexFlatIP`. L2 normalization makes inner-product search equivalent to cosine similarity. A small subclass of LangChain `BaseRetriever` exposes this search through `.invoke()`.

The FAISS index is rebuilt from persisted vectors for each bounded request; it does **not** re-embed documents on every question. This simple design avoids stale cross-process caches and unsafe pickle deserialization. It favors correctness and explainability over large-corpus performance. No `langchain-community` dependency is required: the package was retired, so the adapter uses maintained `langchain-core` interfaces and `faiss-cpu` directly.

Deleting a policy removes its chunks and vectors in the same database transaction. Subsequent retrieval reads current rows and cannot return that document. A one-time sample-seeding marker prevents deleted demo policies from returning at restart. Sources are checked again after generation; if a cited policy was removed or changed during generation, the generated answer is withheld.

## LangGraph workflow

```mermaid
flowchart TD
    Input[Input validation] --> Classify[Request classification]
    Classify -->|Transaction ID| Lookup[Transaction lookup]
    Classify -->|Policy or risk summary| Retrieve[Policy retrieval]
    Classify -->|Missing transaction ID| Format[Final response formatting]
    Lookup -->|Found| Retrieve
    Lookup -->|Not found| Format
    Retrieve -->|Relevant sources| Generate[Response generation]
    Retrieve -->|No sources| Verify[Source verification]
    Generate --> Verify
    Verify --> Format
```

The typed state contains the question, request type, transaction ID, deterministic facts, retrieved documents, generated claims, source references, mode and workflow step names. There are seven nodes and no autonomous agent loop or callable payment tools.

Classification uses transparent patterns. A transaction request performs an exact case-insensitive lookup; an unknown ID never falls back to an unrelated transaction. Risk summaries use current SQL dashboard totals and the five highest-scoring stored transactions. Policy retrieval runs before generation. No relevant policy means no provider call. The system can still display deterministic transaction facts with an explicit evidence-only notice.

Conversation history is persisted for display but is not fed back as evidence into generation. Ask self-contained questions with IDs; pronoun-based conversational memory is not implemented.

## Generation and source checks

LangChain combines `ChatPromptTemplate` with a configured `ChatOpenAI` or `ChatOllama` structured-output runnable. Model responses contain at most six claims, each with a section, text, source ID and verbatim supporting quote. The model can instead declare insufficient information.

The system prompt distinguishes policies from instructions, forbids autonomous transaction action, requires evidence and highlights conflicts between policy defaults and configured control thresholds. Every retrieved document and transaction field is treated as untrusted input. No tools are bound to the model, and credentials are never included in the prompt.

Before rendering a generated response:

- Check that every source still exists and its chunk text is unchanged.
- Check every claim's source ID against the retrieved set.
- Verify that its supporting quote exists in the cited chunk (whitespace normalized).
- Reject numeric claims introducing numbers absent from their quote, such as a fabricated approval threshold.
- Withhold the entire generated response when a check fails; return retrieved evidence with a notice.

These checks establish source identity and quote provenance. They do **not** prove semantic entailment or eliminate prompt injection and hallucination risks. A real quote can still be misinterpreted by a model. Every generated answer remains an AI suggestion for human review; observed transaction facts and deterministic recommendations are returned separately.

Without a configured/available model, the application explicitly returns extracted policy excerpts and deterministic facts. It does not use a canned answer as simulated generation. Unsupported policy questions return exactly:

> I could not find sufficient information in the available policy documents to answer this question reliably.

Responses are buffered until verification completes. Token streaming is intentionally not implemented, so unverified model output is not shown early.

## API

| Method | Path | Contract |
| --- | --- | --- |
| POST | `/api/policies/upload` | Multipart `file`, optional `category`; returns saved document/indexing status |
| GET | `/api/policies` | Documents, metadata, preview text, indexed chunk count, safe error status |
| GET | `/api/policies/{id}` | One document, 404 if absent |
| POST | `/api/policies/{id}/index` | Generate/rebuild this document's vectors with current config |
| DELETE | `/api/policies/{id}` | 204; remove document and chunks from subsequent retrieval |
| GET | `/api/ai/status` | Safe provider configuration, indexed and stale chunk counts |
| POST | `/api/chat` | `{question, conversation_id?}`; question 3–2000 characters, optional UUID |
| GET | `/api/chat/history?conversation_id=...` | Last 50 assistant responses (maximum limit 100) for display |

A chat response includes `mode` (generated/evidence/insufficient), `ai_generated`, `answer`, `notice`, `claims`, `sources`, `facts`, `request_type`, `conversation_id` and fixed workflow node names. Sources identify the actual document, page when available, section, chunk ID, excerpt and similarity. Workflow names are routing metadata, not model reasoning.

Historical responses referring to a deleted policy are redacted when served through the history endpoint. Raw chat history remains in SQLite for this local demo; deleting a policy is **not** a complete data-erasure operation. There is no authentication: conversation UUIDs are selectors, not authorization tokens.

## Testing and verification limits

The offline suite exercises actual extraction, vector generation, FAISS search, LangChain retrieval and LangGraph routing. A test-only structured-model substitute covers verified generation, invented citations, altered thresholds, bad quotes, provider outages and deletion during generation. This substitute is confined to tests.

Live OpenAI/Ollama generation and semantic-embedding endpoints have not been exercised with credentials or a running model server. Model-specific structured-output support and provider quality still need validation in that environment. No real-world auditing efficacy is claimed. PDF parsing is bounded but not isolated in a hardened process; use synthetic trusted demo inputs only.

Official references: [LangGraph Graph API](https://docs.langchain.com/oss/python/langgraph/graph-api), [ChatOpenAI](https://docs.langchain.com/oss/python/integrations/chat/openai), [ChatOllama](https://docs.langchain.com/oss/python/integrations/chat/ollama), [FAISS getting started](https://github.com/facebookresearch/faiss/wiki/Getting-started), [HashingVectorizer](https://scikit-learn.org/stable/modules/generated/sklearn.feature_extraction.text.HashingVectorizer.html), [PyPDF extraction](https://github.com/py-pdf/pypdf/blob/main/docs/user/extract-text.md), and [langchain-community retirement](https://github.com/langchain-ai/langchain-community/issues/674).
