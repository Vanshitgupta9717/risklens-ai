# Container validation

Executed locally on Apple Silicon macOS with Linux ARM64 Docker containers.

| Check | Result |
| --- | --- |
| `uv sync --locked --python 3.11` | Passed |
| `uv run --locked pytest -q` | 145 passed |
| Node 24 `npm ci --no-audit --no-fund` | Passed |
| `npm run lint` | Passed |
| `npm run typecheck` | Passed |
| `npm exec next typegen` + TypeScript in a clean source copy | Passed |
| `npm run test:auth` | 37 passed, including new liveness/readiness tests |
| `docker compose config --quiet` | Passed |
| CI/Dependabot YAML parsing and smoke script shell syntax | Passed |
| `docker compose build` | Both images built successfully |
| Next.js production build inside frontend Docker build | Passed |
| `docker compose up -d --no-build --wait --wait-timeout 120` | Both services healthy |
| Final `docker compose up -d --build --wait --wait-timeout 120` | Passed; both services healthy |
| Host request to `http://localhost:3000/readyz` | 200, `{"status":"ok"}` |
| `bash scripts/container-smoke.sh` | Passed |
| Backend UID, bundled policies and SQLite writes | Passed (UID 10001) |
| SQLite data across forced backend container recreation | Passed; temporary test database removed |
| Backend with `PORT=8123` | Healthcheck and HTTP request passed; temporary container removed |

The smoke test checks frontend `/healthz`, `/readyz`, `/demo`, direct service-DNS
connectivity from the frontend container, unauthenticated API rejection (401),
non-root UIDs and writable backend storage. Readiness uses the application's
server-side backend URL configuration.

The local images use ARM64. GitHub-hosted AMD64/ARM64 CI runs and optional GHCR
publication have been configured but have **not** been executed from this workspace.
Authenticated browser flows against a live Supabase project were not tested;
local smoke checks deliberately run without credentials and do not bypass auth.
No cloud infrastructure was provisioned and no images were published.

Earlier host npm and Docker attempts encountered environment/permission issues;
a clean Node 24 dependency installation and the successful Docker checks above
supersede those failed attempts. The original application dependency lockfiles
were retained.
