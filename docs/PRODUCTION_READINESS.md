# Production readiness review — 2026-12-28

The existing Next.js/FastAPI architecture, workspace authorization, deterministic risk rules, LangGraph workflow, and visual design are retained. This is a hardening pass, not a rebuild. No deployment was performed and no existing database or local secret file was modified.

## Changes

- Production builds use Next.js's supported `--webpack` mode. The default Turbopack build failed when its CSS worker attempted a prohibited local port bind, including on a permission-elevated attempt. Webpack produces the production application successfully in this environment.
- `.nvmrc` pins the tested native Node runtime (26.12.1); `.npmrc` enforces the existing Node engine requirement during installation. The shell previously selected Node 21.5.0, causing Vitest startup errors and an incompatible Next native compiler fallback. Use `nvm use` before installation or commands.
- `npm start` binds to `0.0.0.0`, allowing hosted ingress to reach the application. Next's identifying response header is disabled.
- A shared URL validator removes silent production localhost fallbacks from both the API proxy and account deletion. Production requires explicit `SITE_URL` and `API_BASE_URL` when used. Origins reject credentials, paths, fragments and queries; production frontend origins require HTTPS. HTTP backend addresses remain supported for trusted private networks.
- Production backend configuration validates exact HTTPS CORS origins. `[]` is appropriate for the same-origin Next proxy. Preflight bypasses rate accounting, and CORS wraps body/rate-limit rejections. `Retry-After` and download filenames are exposed to approved origins; credentialed cross-origin cookies remain disabled because the backend uses bearer authentication.
- Public `GET /healthz` reports process liveness without authentication, rate-store, workspace database or provider calls. The existing authenticated `/api/health` contract remains intact. Liveness is **not** a provider/database readiness check.
- ASGI body limits run before JSON and multipart parsing: 64 KiB ordinary requests; 6 MiB complete CSV/policy uploads, including multipart overhead. Both declared and actual streamed sizes are enforced, including absent/misleading Content-Length. Body reads have a 30-second deadline; malformed lengths return 400, oversized bodies 413, slow bodies 408.
- Existing persistent IP and verified-subject quotas remain (120 ordinary and 10 AI requests/minute by default). Added a persistent aggregate AI budget of 60/minute and a two-operation AI concurrency cap per worker. Upload/index/chat all count as expensive operations. Full slots return 429 with Retry-After rather than queueing large AI snapshots. Unauthenticated guests cannot invoke LLMs; the public demo invokes none.
- IP rate-store I/O runs in the thread pool rather than blocking the event loop. An unavailable protection store fails closed with 503. Application exception logging records the exception class rather than raw upstream errors; SQLAlchemy hides bound parameters in exception output and checks pooled connections before reuse.
- Existing provider timeouts, zero OpenAI retries, bounded output, source validation, and evidence-only fallback remain. Tests cover provider outages and withheld invalid generations. No fabricated AI answer is substituted.
- Browser safe reads retry temporary transport/502/503/504 failures at most twice with cancellation and jitter within a 120-second overall budget. Mutations, 401s and 429s are never automatically repeated. Proxy reads time out after 25 seconds, leaving room for cold-start recovery; mutations have a 110-second upstream timeout. Account deletion now has a timeout and rejects upstream redirects.
- Workspace navigation no longer includes the section name in the shared dataset refresh key. Explicit mutations/reloads still refresh data. A previously loaded snapshot remains visible when refresh fails, with error/retry controls; analysis actions remain disabled on errors. Cold-start loading offers access to the static synthetic demo.
- Workspace feature panels load through dynamic imports. Chart color constants are separated so transaction tables no longer import Recharts just for colors. Typography, colors, glass styling and animation settings are preserved. Browser testing found the demo navigation overflowed at 320px; its existing flex layout now wraps on small screens. The horizontally scrollable demo table is keyboard-focusable and named.
- Existing fonts are self-hosted through Fontsource with subset unicode ranges and `font-display: swap`; no build-time Google Fonts download is required. Existing provider icons total only 28 KiB, use explicit dimensions, and are not candidates for lossy recompression. No large application raster imagery was found.
- Optional workflow, scikit-learn, PDF parsing/splitting and report libraries load on use. Local process import time improved from 3.31 seconds to 1.04 seconds in single measurements on this machine (not a hosting SLA).
- FAISS retrieval builds its index in batches of 64 ORM rows instead of retaining the full corpus's Python embedding lists and a second full matrix. Current-source checks and deletion semantics remain; no stale cross-workspace cache was added. Chat history fetches current document IDs once per response rather than once per message.
- Added development/production environment examples and ignore rules for credential files, database copies, coverage and build artifacts. Production examples contain no loopback service URLs.
- Added regression tests for configuration, independent liveness, CORS error handling, streamed request limits, AI quotas/capacity, read retries, mutation safety, synthetic-data provenance and public-demo accessibility/responsiveness without a backend.

## Configuration and deployment

1. Frontend: `cd frontend && nvm use && npm ci`. Provide the variables from `.env.production.example`. `NEXT_PUBLIC_SUPABASE_URL`, the **publishable** key, and the Turnstile site key are intentionally public and must be present at build time. Never place OpenAI keys, Supabase service-role keys, OAuth secrets, SMTP credentials or database credentials in a `NEXT_PUBLIC_*` variable.
2. Build with `npm run build`; serve with `npm start -- --port 3000`. Set runtime `SITE_URL` to the canonical HTTPS frontend origin and `API_BASE_URL` to the backend origin. Remove local development `.env.local` files from production build contexts; environment files are ignored by Git but are still read by Next.
3. Backend: use Python 3.11+, `uv sync --frozen`, and settings from `backend/.env.production.example`. Start from `backend` with `.venv/bin/uvicorn app.main:app --host 0.0.0.0 --port 8000 --workers 1 --limit-concurrency 32 --timeout-keep-alive 5`. Keep the repository's `policies` directory available for new workspace seed policies. Increase workers only after measuring memory and contention.
4. Point the hosting liveness probe at `/healthz`. Allow an initial startup grace period and set ingress/backend response timeouts consistently with the proxy's 110-second mutation timeout. The public `/demo` route is prerendered and remains usable without FastAPI.
5. SQLite needs a persistent local volume containing `WORKSPACE_DATA_DIR`, including `rate_limits.db`. Multiple backend hosts must use the shared PostgreSQL mode; separate local SQLite stores do not provide a shared global quota or shared workspaces. Back up data and test restoring it before launch. Do not copy the existing local databases into a public deployment.
6. Terminate TLS at a trusted ingress. Restrict direct backend access where possible, enforce matching request-size limits at ingress, and trust forwarded client addresses only from explicitly configured proxy IPs. The application does not trust arbitrary X-Forwarded-For headers. Without trusted forwarding, the Next proxy's IP bucket is shared by users (conservative but potentially restrictive).
7. Configure Supabase signing keys, enabled providers, canonical callback/redirect URLs, SMTP/SMS and CAPTCHA in the existing authentication setup guide. Authentication and provider availability were not exercised against a live paid provider in this review.
8. Keep LLM/embedding generation opt-in (`LLM_PROVIDER=none`, `EMBEDDING_PROVIDER=local_hash` by default), tracing disabled unless approved for the dataset, and provider-side spend caps enabled before allowing paid generation. Per-minute quotas are not monthly spend ceilings.

## Data and secret review

The repository's source/configuration/docs, API routes and schemas, authentication boundary, database namespace implementation, AI retrieval/generation/indexing, dependencies, frontend data flow, public assets and tests were reviewed. A pattern scan read 152 first-party text files, including local env files, without printing values. It found no provider-token patterns, private keys, credential-bearing database URLs or JWTs. The populated key variables in local env files were Supabase **publishable** keys. Model-provider keys and service-role credentials remain backend-only. This pattern scan is not proof that arbitrary secrets are absent.

This directory has **no `.git` repository**, so tracked-file status and prior commit history could not be audited. Existing local databases, PDFs, screenshots and env files are excluded from deployment inputs by policy/documentation and ignore rules; they were not deleted. `.gitignore` cannot remove previously committed files in any future/remote repository.

The public demo uses only `frontend/lib/demo.json`, generated in an in-memory database by `backend/scripts/export_public_demo.py` from the deterministic fictional generator and fictional policy files. A regression test checks its summary and displayed transaction values against freshly generated data. Real user databases are never sources for this export. Public-demo browser tests block `/api/*` and confirm no private requests occur.

## Dependency audit and release limitations

`npm audit`: zero known vulnerabilities. Python audit: nine advisory entries across two transitive packages, representing five distinct advisory IDs; some entries are duplicated by the advisory feed. Full machine-readable results are in `docs/verification/`.

- `orjson 3.13.0`, required transitively by LangGraph/LangSmith: four distinct upstream advisories, including a [high-severity serializer advisory](https://github.com/advisories/GHSA-gxwc-9pfr-x84p). No patched version was published in the reviewed advisory. FastAPI uses its standard JSON response and application code does not directly call orjson, but that does not establish that all transitive paths are unaffected. **This remains a release risk requiring remediation or an explicit risk decision.** No brittle runtime monkey-patch, suppressed advisory, or unverified downgrade was introduced.
- Pillow 13.0.0, required by ReportLab: [ImageMath advisory](https://github.com/advisories/GHSA-rr9w-vmjp-9cg9), no published patch. Application code does not call ImageMath or accept image uploads. Keep that restriction and update when a fixed dependency becomes available.

Additional limitations: authenticated browser tests require an isolated Supabase account/session; PostgreSQL cross-host behavior has not been exercised against a running Postgres service; OAuth/MFA/email/SMS and real AI services require staging validation. Large-workspace analytics, exports and risk-register aggregation still scale with dataset size. PDF parsing remains in process with file/page/text limits; worker memory limits at hosting level remain necessary. AI concurrency is per worker; the persistent minute budget is shared only when all workers use the same rate store. Account deletion spans local storage and Supabase and cannot be a distributed atomic transaction. No infrastructure, TLS, backups, disaster recovery, load test or deployment is claimed complete.

## Verification results

| Check | Result |
| --- | --- |
| Backend `pytest -q` | 145 passed; includes API, permissions, tenant isolation, imports, rules, reports, AI fallback and production regressions |
| Backend `ruff check .` | Passed |
| Backend `python -m compileall -q app` | Passed; no separate backend type-check/build task is configured |
| Backend `python -m pip check` | No broken requirements |
| Frontend `npm run lint` | Passed |
| Frontend `npm run typecheck` | Passed |
| Frontend `npm run test:auth` | 33 passed across 3 files |
| Frontend `npm run build` | Passed with Webpack; all 16 routes emitted, including static `/demo` |
| Browser `npm run test:integration` | 8 passed, 0 failed, 13 skipped (missing isolated authenticated session) |
| npm dependency audit | 0 known vulnerabilities |
| Python dependency audit | 9 feed entries / 5 unique advisories in 2 packages, no published fixes; unresolved as described above |
| First-party secret pattern scan | No matching credential patterns; no Git history available |

The browser command includes every `tests/*.test.mjs` file, including the existing auth and polish suites. Public/auth checks cover redirects, guest API denial, disabled unconfigured auth, no runtime errors, accessibility, reduced motion, dark/light appearance and responsive layouts. The added demo check covers 320/390/768/1440 widths and blocks API access. Screenshots are in ignored `frontend/test-results/production-demo-{320,1440}.png` and auth screenshots in the same directory. The authenticated integration/polish cases were invoked but skipped by their existing credential guard; no test was disabled to hide a failure.

The initial browser attempt failed because the installed Playwright expected Chromium revision 1234 while only 1248 was cached. Installing its matching browser into `/tmp/risklens-playwright` resolved that setup failure. The new 320px check then found and verified the responsive navigation fix. An intermediate liveness regression test had an import name shadowing bug; this was fixed before the final 145-test pass.

To repeat local checks:

```sh
cd backend
uv sync --frozen
.venv/bin/pytest -q
.venv/bin/ruff check .
.venv/bin/python -m compileall -q app
.venv/bin/python -m pip check
cd ../frontend
nvm use
npm ci
npm run lint
npm run test:auth
npm run build
npm run typecheck
npx playwright install chromium
```

Public/auth browser tests expect an **unconfigured auth build**. Use a separate build directory so real deployment configuration is preserved:

```sh
NEXT_DIST_DIR=.next-smoke NEXT_PUBLIC_SUPABASE_URL= NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY= AUTH_EMAIL_ENABLED=false AUTH_PROVIDERS= npm run build
NEXT_DIST_DIR=.next-smoke NEXT_PUBLIC_SUPABASE_URL= NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY= AUTH_EMAIL_ENABLED=false AUTH_PROVIDERS= npm start -- --port 3105
# In another terminal, from frontend:
npm run test:integration
```

For private integration/polish cases, use a separate configured staging build, an isolated seeded test account, `AUTH_STORAGE_STATE=/absolute/path/to/private-state.json`, `INTEGRATION_URL`, and `INTEGRATION_ALLOW_MUTATIONS=1`. Those tests reset and modify that account's workspace. Run `node --test --test-concurrency=1 tests/integration.test.mjs tests/polish.test.mjs`; do not point them at a real user's workspace. Rebuild the default production output afterward so generated Next type references target `.next` again.
