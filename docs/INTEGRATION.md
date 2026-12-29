# Frontend/backend integration and final checks

All eight workspace screens use the FastAPI backend through Next.js's same-origin `/api` proxy. The landing page embeds the actual overview. There are no fabricated dashboard counts, trend points, suppliers or risk assessments. The seed consists of explicitly fictional records persisted in SQLite; the illustrated landing-page policy and the reset description describe the sample dataset, not live statistics.

| Screen | Backend data and actions |
| --- | --- |
| Overview | Summary, charts, paginated active findings, supplier details; review-status and heatmap links |
| Transaction Review | Search, filtering, sorting, pagination, detail/control tests, CSV import, analysis and export |
| Risk Register | All pages of active findings; status, reviewer, note, likelihood and impact updates |
| Internal Controls | Control definitions, current thresholds, test outcomes and links to matching findings |
| Policy Library | Stored policy content; upload, indexing, deletion and document links |
| AI Risk Assistant | Configuration, persisted conversation history, chat, inspectable sources and links to policies/transactions |
| Reports | Server summary totals and review counts; findings/transaction CSVs and summary/detailed PDF assessments |
| Settings | Saved thresholds with reanalysis, confirmed demo reset, live API version/status and downloadable OpenAPI schema |

## Request and interaction behavior

- Shared requests use uncached fetches, cancellation and a two-minute timeout. Structured CSV and FastAPI validation errors are rendered as readable messages.
- Search/detail results belong to their request key. Changing a filter, transaction or retry invalidates old results immediately; canceled requests cannot overwrite newer data.
- Initial workspace loads show skeletons. Refreshes show an explicit status, and failed loads expose retry. Successful mutations trigger fresh dashboard, findings, controls and policy requests.
- Transaction drawers refresh after mutations while preserving other unsaved assessments, and close when following policy/assistant links. Missing policy links show an unavailable state rather than silently doing nothing.
- CSV, PDF and OpenAPI downloads show progress and recoverable errors within the current screen. Errors no longer navigate the browser to an API response.
- AI configuration, history and chat failures have distinct recovery paths. A failed chat or review save keeps its draft; failed history retrieval can be retried or bypassed by starting a new conversation.
- Report rule counts and review totals come from backend records. Supplier failures are shown explicitly with retry; no invented supplier or numeric fallback is displayed.

## Repeatable browser checks

Use Node 24 and `npm ci` in `frontend`, then `npx playwright install chromium`. The suite uses Node's test runner with Playwright. It exercises actual HTTP responses and database writes; only failure and latency tests intercept requests.

`npm run test:integration` runs the workflow and polish test files sequentially. `npm run test:polish` runs only the read-only accessibility, responsive, keyboard and report-export checks. These checks use axe-core on the landing page, all eight workspace routes, dark Overview and the search dialog. Stable color checks run with reduced motion enabled so they measure the finished UI rather than an intermediate theme transition. Preference and keyboard tests also exercise ordinary motion separately.

The suite imports transactions, changes reviews and thresholds, uploads/deletes a test policy, and resets demo data. **Use a separate database and ports**, as shown below. It refuses to run without the explicit mutation flag.

Terminal 1, from `backend`:

```sh
DATABASE_URL=sqlite:////private/tmp/risklens-phase5-integration.db \
SEED_DEMO=true LLM_PROVIDER=none EMBEDDING_PROVIDER=local_hash \
uv run uvicorn app.main:app --host 127.0.0.1 --port 8105
```

Terminal 2, from `frontend`:

```sh
NEXT_DIST_DIR=.next-integration API_BASE_URL=http://127.0.0.1:8105 npm run build
NEXT_DIST_DIR=.next-integration API_BASE_URL=http://127.0.0.1:8105 npm start -- --port 3105
```

Terminal 3, from `frontend`:

```sh
INTEGRATION_ALLOW_MUTATIONS=1 npm run test:integration
```

`INTEGRATION_URL` changes the frontend URL. `PLAYWRIGHT_EXECUTABLE_PATH` optionally selects an already installed Chromium executable. `NEXT_DIST_DIR` keeps integration builds separate from a running development server. Stop both test servers with Ctrl+C after verification.

The browser suite covers all workspace navigation, backend metric reconciliation, transaction filters/pagination, review persistence across reanalysis, rating-to-heatmap navigation, threshold saves, atomic CSV validation/import, policy read/upload/reindex/delete, assistant history/sources, downloads, loading/error/empty states, retries, keyboard search, sidebar controls, mobile navigation, theme persistence, reset confirmation and unknown routes. It also checks for uncaught browser runtime errors, page overflow at 320/390/768/1440px, dialog focus trapping/restoration, reduced motion, reduced transparency and forced colors. The report checks download both PDF scopes and exercise failure recovery.

Screenshots, PDF samples and detailed axe results are written to ignored `frontend/test-results/`. Backend PDF tests use pypdf to reconcile content, count pages, verify notes and exercise markup escaping, long notes, empty datasets, inactive findings and mixed currencies. Use Poppler to inspect the visual PDF output when changing its layout.

Verification uses local lexical retrieval with real FAISS/LangChain/LangGraph execution. Live OpenAI/Ollama generation, other browsers, full assistive-technology conformance and production deployment remain outside this check. PDF assessment generation, CSV exports and PDF policy ingestion are implemented independently.
