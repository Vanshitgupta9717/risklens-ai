# Authentication upgrade verification

Verification date: 20 December 2026. No live Supabase project, OAuth client, SMTP or SMS credentials were supplied. All provider flags remain disabled in the example configuration. No paid services were provisioned.

## Checks completed

| Check | Result |
|---|---|
| Backend pytest | 134 passed |
| Backend Ruff | Passed |
| Frontend auth tests (Vitest) | 28 passed; Supabase calls/settings mocked |
| Frontend type check | Passed |
| Frontend ESLint | Passed |
| Next.js production build | Passed using `next build --webpack` on Node 24.22.1 |
| Public/auth browser tests | 7 passed |
| Legacy authenticated workspace browser tests | 13 explicitly skipped: require AUTH_STORAGE_STATE for an isolated configured test account |
| Auth accessibility | No axe WCAG A/AA violations across five auth routes, light/dark themes and 390px/1440px widths |
| Browser runtime errors | None observed |

Turbopack's build worker was blocked by the environment's local-port sandbox restriction. The production build was verified with the supported Webpack build option; this is not a claim that the sandbox's Turbopack restriction was resolved. The normal `npm run build` script retains Next.js's default compiler.

## Security evidence

- Real JWT verification with test signing keys rejects invalid signatures, wrong issuer/audience/subject, expired tokens and malformed bearer tokens.
- Requests without authentication are denied for transactions, findings, policies, controls, reports, health and AI endpoints. Guests cannot reset data, upload policies or call chat.
- Cross-user tests use two actual private SQLite stores and exercise transaction/finding reads and updates, policy reads/deletions/reindexing, conversations, dashboard data and exports.
- Backend permissions reject unauthorized analyst/reviewer/viewer actions. Frontend-provided user/role/workspace fields cannot elevate access.
- Deletion requires explicit confirmation, targets only the authenticated namespace, and rolls back database deletion when the identity provider fails.
- Rate limits and restricted CORS are tested. Responses use no-store headers.
- Mocked auth action tests cover login success/failure, signup validation, verification redirection, account-safe password recovery, reset authorization, session revocation, OAuth dispatch/callback errors, redirect allowlisting, OTP expiry/cooldown and disabled SMS.
- Provider settings tests ensure disabled/unconfigured methods are hidden and settings-fetch failures fail closed.
- Playwright checks all private module redirects, private API denials, demo content and absence of private API calls, password visibility, missing-provider states, homepage actions, responsive layouts, reduced motion and automated accessibility.

## Not yet verified live

Google, GitHub, Microsoft, LinkedIn OIDC, Slack OIDC, Facebook, Discord, Apple, phone SMS, magic-link/email delivery, hosted cookie refresh/PKCE, authenticator MFA, manual identity linking and account deletion with a real Supabase identity require configured test credentials. Additional provider brand assets must be supplied from their authorized brand kits before those options become visible.

The PostgreSQL schema-isolation and database-backed rate-limit branches are implemented but were not exercised against a live Supabase PostgreSQL instance. Docker was installed but no daemon was available. Before production, run cross-user and RLS/privilege tests against the actual Supabase project, and review backup/retention and identity/database deletion reconciliation. SQLite isolation and the existing deterministic/RAG/report functionality were exercised in the backend suite.

## Reproduce

```sh
# backend
uv sync
uv run pytest -q
uv run ruff check app tests scripts

# frontend; Node >=22.13
npm ci
npm run test:auth
npm run lint
npm run typecheck
npm run build -- --webpack
npm run start -- --port 3105
# in another terminal
npm run test:integration
```

Install the matching Playwright browser with `npx playwright install chromium`, or set PLAYWRIGHT_EXECUTABLE_PATH to a compatible existing Chromium. Browser tests default to http://127.0.0.1:3105. Unconfigured-auth tests intentionally run with empty project variables. For the legacy authenticated tests, use a separate configured instance, set SITE_URL to its origin, save an isolated test user's Playwright storage state outside Git, and set AUTH_STORAGE_STATE plus INTEGRATION_ALLOW_MUTATIONS=1. Those tests reset/import/delete test workspace data.

Screenshots and the detailed axe report are generated under `frontend/test-results/` (ignored by Git). Setup instructions and verified documentation sources are in [AUTH_SETUP.md](AUTH_SETUP.md).
