# RiskLens AI

**Intelligent Risk. Informed Decisions.**

An independent portfolio project for transaction screening, internal control review, and policy-grounded risk analysis. RiskLens AI combines deterministic controls with an explainable, evidence-first AI assistant so reviewers can see what triggered, why it triggered, and what evidence supports a response.

> Fictional educational demonstration. No affiliation with or endorsement by PwC or Apple. Not production auditing software, legal advice, or a regulatory certification.

<!-- Replace the pending badge with the real Actions badge after the first push. -->
![Python](https://img.shields.io/badge/Python-3.11%2B-3776AB?logo=python&logoColor=white)
![Next.js](https://img.shields.io/badge/Next.js-16-black?logo=nextdotjs)
![TypeScript](https://img.shields.io/badge/TypeScript-5.9-3178C6?logo=typescript&logoColor=white)
![FastAPI](https://img.shields.io/badge/FastAPI-0.165-009688?logo=fastapi&logoColor=white)
![LangChain](https://img.shields.io/badge/LangChain-1.x-1C3C3C)
![LangGraph](https://img.shields.io/badge/LangGraph-1.x-1C3C3C)
![License: MIT](https://img.shields.io/badge/License-MIT-yellow.svg)

**Live demo:** Not deployed yet. The no-login local demo is available at `/demo`; see [zero-cost deployment](docs/DEPLOYMENT.md) for the Vercel Hobby and Render Free configuration. The repository must be connected to authenticated provider accounts before public URLs can be verified.

## Why this project

Finance and procurement teams need a repeatable way to surface transaction exceptions and connect them to control expectations. Manual review can miss duplicate invoices, approval gaps, vendor eligibility issues, missing support, and self-approval. A flag alone is not a conclusion, and a language model should not decide whether a transaction is fraudulent or authorized.

RiskLens AI screens fictional invoice data using explicit, inspectable rules; stores evidence and reviewer decisions; and retrieves relevant policy passages when a user asks a question. Human reviewers retain decision authority. This makes the project relevant to enterprise risk consulting, operational risk, internal controls, compliance, data governance, and explainable AI discussions.

## Application screenshots

These screenshots are from the working application and use the fictional demo dataset.

| Overview | Transaction review |
| --- | --- |
| ![RiskLens AI overview dashboard](docs/screenshots/overview.jpg) | ![Transaction details and risk evidence](docs/screenshots/mobile-transaction.jpg) |
| Policy library | Landing page |
| ![Policy library on a mobile viewport](docs/screenshots/mobile-policies.jpg) | ![RiskLens AI landing page](docs/screenshots/landing.jpg) |

## Features

- **Transaction screening:** six deterministic controls for duplicate invoices, missing approval, vendor status, missing document references, high-value transactions, and segregation of duties.
- **Evidence and scoring:** each exception shows rule evidence and a recommended review action. Rule weights combine into a capped 0–100 prioritization score and severity band; this is not a probability.
- **Review workflow:** persistent finding status, reviewer label, notes, and optional human likelihood/impact ratings. Reanalysis preserves review history and marks no-longer-triggered findings inactive.
- **Control analytics:** dashboard counts, currency-separated values, trends, control test outcomes, and a heatmap based only on explicit human ratings.
- **Policy library and RAG:** PDF, TXT, and Markdown ingestion; chunking; embeddings; FAISS retrieval; citations; and a configurable evidence-only or model-assisted answer path.
- **AI safeguards:** explicit seven-node LangGraph flow, source and quote checks, numeric claim checks, bounded inputs, and evidence fallback when generation is unavailable or rejected.
- **Imports and reports:** validated atomic CSV uploads, sample CSV download, CSV exports, and summary/detailed PDF assessment reports.
- **Application experience:** responsive Next.js interface, same-origin API proxy, public `/demo` preview, and optional Supabase-backed authenticated workspaces when configured.
- **Container support:** multi-stage frontend/backend Dockerfiles and a Compose setup with persistent data volume and health checks.

## System architecture

```mermaid
flowchart LR
  Browser[Next.js 16 / React 19 / TypeScript] -->|same-origin /api proxy| API[FastAPI + Pydantic]
  CSV[CSV upload] --> Validate[Schema, type, size and row validation]
  Validate --> API
  API --> Services[Application services]
  Services --> Rules[Deterministic Python risk engine]
  Services --> ORM[SQLAlchemy]
  ORM --> DB[(SQLite by default<br/>PostgreSQL supported)]
  Services --> AI[Policy retrieval and chat workflow]
  AI --> LC[LangChain: split, embed, retrieve, generate]
  LC --> FAISS[FAISS vector index]
  LC --> Providers[Local hash / OpenAI / Ollama]
  AI --> DB
  Services --> Reports[CSV and PDF exports]
  Reports --> Browser
```

The rules engine is pure Python and does not call the database or a model. The application service maps stored transactions to rule inputs and persists results. The default local configuration uses SQLite and a deterministic local lexical embedding implementation; no model provider credentials are needed for evidence-only use.

### Risk detection workflow

```mermaid
flowchart TD
  Upload[CSV upload or stored transactions] --> Validate[Validate headers, rows, types and limits]
  Validate --> Normalize[Normalize vendor and invoice keys]
  Normalize --> Evaluate[Evaluate six deterministic controls]
  Evaluate --> Findings[Persist evidence, tests and findings]
  Findings --> Score[Aggregate rule weights; cap at 100]
  Score --> Review[Human review, notes and optional ratings]
  Review --> Analytics[Dashboard and assessment exports]
  Findings --> Recheck[Reanalysis after imports or threshold changes]
  Recheck --> Findings
```

The currently implemented controls are `DUP` duplicate invoice (35), `APR` approval exception (30), `VEN` vendor eligibility (40), `DOC` missing supporting document reference (15), `VAL` high value (10), and `SOD` same initiator and approver (30). Triggered weights add and cap at 100. Bands are None (0), Low (1–24), Medium (25–49), High (50–74), and Critical (75–100). Missing identity information or unsupported currency thresholds can produce “Not evaluated,” never an assumed pass.

### LangChain, RAG, and LangGraph

```mermaid
flowchart LR
  Policy[PDF / TXT / Markdown] --> Extract[Extract and normalize text]
  Extract --> Split[LangChain section-aware chunks]
  Split --> Embed[Local hash / OpenAI / Ollama embeddings]
  Embed --> Store[(SQLite policy chunks and vectors)]
  Store --> Index[FAISS inner-product index]
  Question[User question] --> Graph[LangGraph: seven explicit nodes]
  Graph --> Classify[Validate and classify]
  Classify --> Facts[Optional transaction facts]
  Facts --> Retrieve[LangChain retriever]
  Index --> Retrieve
  Retrieve --> Generate[Configured model or evidence fallback]
  Generate --> Verify[Verify source IDs, quotes and numeric claims]
  Verify --> Answer[Answer with inspectable source references]
```

The seven-node workflow validates input, classifies intent, optionally looks up a transaction, retrieves policy evidence, generates or falls back to evidence, verifies claims, and formats the response. It has no autonomous tool loop. The default `local_hash` embeddings provide lexical retrieval, not neural semantic understanding. Citation checks validate provenance and quoted support but cannot guarantee that an interpretation is correct. See [AI integration details](docs/AI_INTEGRATION.md).

### Database schema

```mermaid
erDiagram
  TRANSACTIONS ||--o{ RISK_FINDINGS : produces
  TRANSACTIONS ||--o{ CONTROL_TESTS : receives
  INTERNAL_CONTROLS ||--o{ RISK_FINDINGS : defines
  INTERNAL_CONTROLS ||--o{ CONTROL_TESTS : defines
  RISK_FINDINGS ||--o{ REVIEW_NOTES : has
  POLICY_DOCUMENTS ||--o{ POLICY_CHUNKS : contains
  TRANSACTIONS {
    string transaction_id PK
    string invoice_number
    string vendor_id
    integer amount_minor
    string currency
    integer risk_score
  }
  INTERNAL_CONTROLS {
    string control_id PK
    string title
    integer weight
    integer threshold_minor
  }
  RISK_FINDINGS {
    string finding_id PK
    string transaction_id FK
    string rule_id FK
    string review_status
    boolean active
    integer likelihood
    integer impact
  }
  CONTROL_TESTS {
    integer id PK
    string transaction_id FK
    string control_id FK
    string result
  }
  REVIEW_NOTES {
    integer id PK
    string finding_id FK
    string text
  }
  POLICY_DOCUMENTS {
    string document_id PK
    string name
    string indexing_status
  }
  POLICY_CHUNKS {
    string chunk_id PK
    string document_id FK
    integer chunk_index
    string content
  }
  APPLICATION_SETTINGS {
    string key PK
    json value
  }
  AUDIT_EVENTS {
    integer id PK
    string action
    json details
  }
  CHAT_HISTORY {
    integer id PK
    string conversation_id
    string content
  }
```

Amounts are stored as integer minor units and aggregated without combining currencies. `risk_findings` is unique by transaction and rule; findings can remain as inactive history so reviewer notes survive reanalysis.

## REST API overview

The FastAPI OpenAPI schema is available at `/openapi.json`; Swagger UI is at `/docs` while the backend is running. Main routes:

| Area | Routes |
| --- | --- |
| Health | `GET /healthz`, `GET /api/health` |
| Transactions | `GET /api/transactions`, `GET /api/transactions/{id}`, `POST /api/transactions/upload` |
| Risk register | `POST /api/risks/analyze`, `GET /api/risks`, `GET /api/risks/{id}`, `PATCH /api/risks/{id}/status` |
| Controls and dashboard | `GET /api/controls`, `PATCH /api/controls/{id}`, `GET /api/controls/results`, `GET /api/dashboard/summary`, `GET /api/dashboard/charts` |
| Policies and AI | `GET /api/policies`, `POST /api/policies/upload`, `GET/DELETE /api/policies/{id}`, `POST /api/policies/{id}/index`, `GET /api/ai/status`, `POST /api/chat`, `GET /api/chat/history` |
| Data and reports | `GET /api/sample.csv`, `GET /api/reports/export`, `GET /api/reports/assessment.pdf`, `POST /api/demo/reset` |

Uploads validate the complete CSV before insertion; invalid rows reject the whole file. See the detailed [API contract](docs/BACKEND_API.md) for schemas, filters, status codes, and examples. Authenticated workspace routes require configured Supabase credentials; the local public demo does not.

## Quick start: Docker

Requirements: Docker Engine or Docker Desktop with Compose v2.24+.

```bash
git clone https://github.com/<your-github-username>/risklens-ai.git
cd risklens-ai
docker compose up --build --wait
```

Open [http://localhost:3000/demo](http://localhost:3000/demo). No provider key or `.env` file is required for the local public demo. Docker Compose keeps the database in a named volume. To stop the services, run `docker compose down`. `docker compose down --volumes` permanently deletes the demo workspace volume. More details: [container guide](docs/CONTAINERS.md).

## macOS local development

Requirements: macOS, Python 3.11+, [`uv`](https://docs.astral.sh/uv/), and Node.js 22.13+ (the checked-in `.nvmrc` selects Node 24).

Terminal 1, from the repository root:

```bash
cp .env.example backend/.env
cd backend
uv sync --frozen
uv run uvicorn app.main:app --host 127.0.0.1 --port 8000 --reload
```

Terminal 2:

```bash
cd frontend
nvm use  # optional, when using nvm
npm ci
npm run dev
```

Open [http://localhost:3000/demo](http://localhost:3000/demo). The API docs are at [http://127.0.0.1:8000/docs](http://127.0.0.1:8000/docs). To proxy to a backend on another address, set `API_BASE_URL` in `frontend/.env.local`. These commands run local development servers; they do not deploy a public service.

## Environment variables

Backend settings are loaded from `backend/.env` (copy [`.env.example`](.env.example)). Frontend server settings can be set in `frontend/.env.local` (see [`frontend/.env.example`](frontend/.env.example)); Compose settings are documented in [`.env.compose.example`](.env.compose.example). All real `.env` files are ignored by Git.

| Variable | Default | Purpose |
| --- | --- | --- |
| `DATABASE_URL` | `sqlite:///./data/risklens.db` | SQLite database; PostgreSQL is also supported. |
| `CORS_ORIGINS` | localhost frontend origins | Exact allowed browser origins. |
| `SEED_DEMO` | `true` | Seed the empty demo workspace with synthetic transactions. |
| `MAX_UPLOAD_BYTES` | `5242880` | Maximum CSV upload content size (5 MiB). |
| `LLM_PROVIDER` | `none` | `none`, `openai`, or `ollama` for AI answer generation. |
| `EMBEDDING_PROVIDER` | `local_hash` | `local_hash`, `openai`, or `ollama` for policy embeddings. |
| `OPENAI_API_KEY` | unset | Optional server-only OpenAI credential; never use a `NEXT_PUBLIC_*` name. |
| `LLM_MODEL` / `EMBEDDING_MODEL` | configured in `.env.example` | Provider model identifiers. |
| `OLLAMA_BASE_URL` | `http://127.0.0.1:11434` | Optional Ollama server endpoint. |
| `API_BASE_URL` | `http://127.0.0.1:8000` | Next.js server-side API proxy target. |
| `NEXT_PUBLIC_SUPABASE_URL` and `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` | unset | Public client configuration for optional authenticated workspaces. |
| `SUPABASE_SERVICE_ROLE_KEY` | unset | Optional backend-only account deletion capability. Keep secret. |

Additional upload, retrieval, authentication, rate-limit, and request-size options are in the example env files and [AI setup docs](docs/AI_INTEGRATION.md). Never commit credentials or place server secrets in frontend public variables.

## Synthetic demo data

The reproducible sample contains 250 fictional transactions generated from seed `20261207`; the committed CSV is [`sample_data/transactions.csv`](sample_data/transactions.csv). [`sample_data/ground_truth.json`](sample_data/ground_truth.json) records expected injected rule exceptions independently of rule evaluation. Names, invoices, vendors, and policy documents are fictional. The local SQLite database is runtime state and is not part of the public source. Regenerate the sample through `cd backend && uv run python -m app.services.demo`.

## Automated checks

The repository includes backend tests, frontend lint/type checks, browser tests, and a GitHub Actions workflow. Run the core local checks with:

```bash
cd backend
uv sync --frozen
uv run pytest -q
uv run ruff check app tests
uv run ruff format --check app tests
```

```bash
cd frontend
npm ci
npm run lint
npm run typecheck
npm run build
```

The tests include deterministic rule boundaries, CSV validation, review persistence, API behavior, policy retrieval, FAISS/LangChain/LangGraph routing, and safe report exports. Provider-backed calls and a hosted deployment are not implied by the offline suite. Refer to [validation notes](docs/VALIDATION.md) for scope and caveats. No test result badge is shown because this new public repository has not run CI yet.

## Responsible AI and data safeguards

- Deterministic controls produce the risk flags; the LLM does not set scores, approve payments, or make fraud determinations.
- AI responses use retrieved policy evidence, expose source references, and reject unsupported quotes or numeric claims where validation detects them. Failed or unavailable generation falls back to clearly labeled evidence.
- Missing test inputs are represented as not evaluated. Human likelihood and impact ratings are optional and never inferred from the model.
- Synthetic data is the only supplied dataset. Do not upload real personal, financial, supplier, or confidential company data to this portfolio demo.
- Reviewer labels are not verified identities in the unauthenticated demo. Production use requires organization-managed access, retention, audit, privacy, security, and model governance controls.
- Provider calls, when enabled, send relevant retrieved context to the configured provider. Review provider terms and data handling before connecting any sensitive data.

## Known limitations

- No public hosted demo is currently configured. See [deployment details and free-tier limits](docs/DEPLOYMENT.md).
- The offline local embedding baseline is lexical and may miss paraphrases; it is not a neural semantic model.
- Rule thresholds are illustrative and require domain validation, calibration, and client-specific policy mapping before operational use.
- Duplicate detection uses normalized exact keys, not fuzzy matching. Supporting-document checks validate a reference, not the referenced file.
- Amount thresholds are configured for INR; mixed currencies are kept separate and are not converted.
- Policy PDF ingestion extracts text and does not perform OCR on scanned pages.
- Citation validation checks source provenance and quoted text, not every possible interpretation or completeness of an answer.
- The demo is not a substitute for production identity controls, independent security review, accessibility conformance assessment, or financial audit procedures. See [production readiness notes](docs/PRODUCTION_READINESS.md).

## Roadmap

- Validate control logic and thresholds with practitioners and a clearly governed, non-confidential evaluation corpus.
- Add OCR for scanned policy documents and improve retrieval evaluation for paraphrase-heavy queries.
- Expand control coverage with versioned policy mappings and configurable control libraries.
- Add calibrated evaluation metrics, reviewer feedback analysis, and stronger tenant-level audit/retention administration.
- Complete production identity, operational monitoring, deployment, and accessibility reviews before any hosted use.

## Contributing

Bug reports and focused improvements are welcome. Read [CONTRIBUTING.md](CONTRIBUTING.md) before opening an issue or pull request. Please use synthetic examples and never include secrets or private business records.

## Author

**Vanshit Gupta** — independent software engineering portfolio project. The project demonstrates full-stack implementation, risk-control reasoning, data handling, and explainable AI workflow design. For contact, use the public profile linked from the repository owner after publication.

## License and project documentation

Code is available under the [MIT License](LICENSE). See [docs](docs/) for API, AI architecture, authentication setup, container operations, validation, and interview context. Policy examples and demo data are fictional project materials and do not represent any organization.
