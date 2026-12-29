# Verification record

## Phase 5 integration — 14 December 2026

| Check | Result |
| --- | --- |
| Backend `.venv/bin/python -m pytest -q` | 107 passed |
| Frontend `npm run typecheck` and `npm run lint` | Passed |
| Production `npm run build`, Node 24.22.1 | Passed |
| Chromium integration suite against the production frontend and actual FastAPI backend | 9 scenarios passed |

The browser scenarios verify all eight workspace routes, server-derived statistics, pagination and filters, persisted reviews and notes, heatmap navigation, analysis, thresholds, CSV import/export, policy management, assistant history and citations, keyboard search, mobile navigation, theme persistence, reset confirmation, missing routes, loading states, request errors and retries. Unsaved assessments remain intact when another finding is saved. No uncaught browser runtime errors were observed.

Tests ran on ports 3105/8105 with an isolated SQLite database, preserving the existing development workspace. Real backend responses were used for successful workflows; request interception deliberately exercised latency and failures. See [integration setup and repeatable commands](INTEGRATION.md). Live model providers and other browsers remain unverified.

## Earlier Phases 2 and 3 checks

Executed against the implemented Phase 3 source, with isolated temporary SQLite databases and offline AI configuration for tests.

| Check | Result |
| --- | --- |
| `.venv/bin/pytest -q` (from backend) | **107 passed**, 17.96 seconds |
| `ruff check app tests` | Passed |
| `ruff format --check app tests` | 39 files already formatted |
| `npm run typecheck` | Passed |
| `npm run lint` | Passed, no reported findings |
| `npm run build` (Node 24.22.1) | Passed; landing page static, workspace routes dynamic |
| Actual backend startup against existing database | Passed; additive migrations completed and sample policies indexed |
| Live HTTP checks: health, dashboard summary/charts, transaction detail, unresolved risks, Swagger | HTTP 200 |
| Live AI status and chat API | HTTP 200; 5 indexed policies, 16 chunks; approval question returned five source references in evidence mode |
| Browser: AI Risk Assistant through Next.js proxy | Passed; suggested approval question returned labeled evidence, cited policy excerpts and expandable source metadata |
| Browser: Policy Library | Passed; five policies showed Indexed with chunk counts totaling 16 |

The backend suite covers CSV atomicity and validation, deterministic risk rules, dashboard calculations, persistent review updates, PDF/text ingestion, local embeddings, actual FAISS retrieval, LangChain retrieval and LangGraph routing. A test-only model substitute exercises structured generation and rejection of fabricated references, bad quotes and altered numeric thresholds. Provider failures, stale embeddings and policy deletion are also covered. No live provider calls occur in this suite.

The final backend run reported no warnings. Frontend lint uses ESLint 9.39.5 to satisfy the installed Next.js lint-plugin peer dependencies; npm marks that ESLint release as unsupported. Migrating to a compatible maintained lint toolchain remains a tooling follow-up.

The initial sandboxed Turbopack build stalled. It was stopped; the production build succeeded outside that sandbox without changing application code.

The overview was previously inspected in the in-app browser and showed actual seeded data. The Phase 3 assistant and policy library were inspected in the browser, including a rendered source excerpt. A complete mobile, keyboard and cross-browser UI audit has not been completed. Phase 2 heatmap/editing contracts were tested through HTTP APIs, not new frontend controls.

Live OpenAI/Ollama generation and semantic-embedding endpoints remain unverified because no credentials or running model server were configured. The default local embeddings are lexical feature hashing, not a neural semantic model. Source checks establish provenance and do not prove that a model's interpretation is correct. PDF report generation is not implemented; PDF policy ingestion is implemented and tested. No claims of real-world auditing efficacy or production security are made.
