# Containers and CI

From the repository root, with Docker Engine/Desktop running and Compose 2.24+:

```sh
docker compose up --build
```

Open http://localhost:3000 (public demo: `/demo`). No `.env` file or paid service
is needed for the public demo, health endpoints, or evidence-only backend startup.
The backend is reachable only on the Compose network at `http://backend:8000`.
Browser requests retain the existing same-origin `/api` authentication proxy.
`/healthz` checks each process; frontend `/readyz` also checks backend connectivity.

```sh
docker compose up --build --wait
bash scripts/container-smoke.sh
docker compose logs -f
docker compose down
```

`down` preserves the `risklens_backend-data` named volume. `down --volumes` deletes
workspace databases, policy/index data and rate-limit state permanently. Back up
the whole volume while the backend is stopped, including SQLite WAL files. The
volume is initialized with ownership for UID 10001; pre-existing bind mounts must
be writable by that UID. Never bake or copy real databases into an image.
SQLite deployment is intended for one backend instance with local disk; use the
existing PostgreSQL support for multi-instance deployments (see PRODUCTION_READINESS.md).
The workspace directory remains necessary for rate-limit storage with PostgreSQL.

## Configuration and authentication

The existing application requires Supabase for private workspaces; containerization
does not bypass authentication. See [AUTH_SETUP.md](AUTH_SETUP.md). For authenticated
use, copy `.env.compose.example` to root `.env`, set the public Supabase URL and
publishable key, and set `SITE_URL` to the browser-facing **HTTPS** origin. Configure
that origin/callback in Supabase. Terminate TLS with your existing reverse proxy
(or a local trusted HTTPS proxy for development), forwarding to port 3000. The
plain HTTP default is for the public demo; production secure cookies and HTTPS
origin validation remain enabled. No TLS proxy or cloud service is provisioned.

Create optional root `.env.backend` for server-only settings:

```dotenv
SUPABASE_URL=https://your-project.supabase.co
SUPABASE_PUBLISHABLE_KEY=your-public-key
# SUPABASE_SERVICE_ROLE_KEY=...  # only if account deletion is required
LLM_PROVIDER=none
EMBEDDING_PROVIDER=local_hash
# OPENAI_API_KEY=...            # only with OpenAI explicitly enabled
```

Optional root `.env.frontend` holds server-only auth settings such as Turnstile's
secret; use the names in `frontend/.env.example`. These files are ignored by Git
and Docker. Host/orchestrator runtime secrets may be used instead. Compose's
explicit `environment` values override env-file values; database overrides belong
in root `.env` as `DATABASE_URL`. Compose intentionally fixes internal ports to
8000/3000; `FRONTEND_PORT` changes the host port. `FRONTEND_BIND_ADDRESS=0.0.0.0`
exposes the frontend beyond localhost when required by a Linux host/reverse proxy.

Only `NEXT_PUBLIC_*` values are build arguments. They are public, compiled into
browser JS, and require a rebuild when changed. Never pass API keys, passwords,
service-role keys or signing secrets through build arguments. The same public
values must be present at build and runtime. The default image has auth disabled
until rebuilt with public Supabase configuration.

Backend provider settings are read at runtime. For an existing Ollama service,
set `OLLAMA_BASE_URL` to a reachable address; on Docker Desktop the host is
`http://host.docker.internal:11434`. Linux hosts need a host-gateway mapping if using
that hostname. No model service is started and no model is downloaded by default.

## Images and deployment

Frontend uses Node 24, `npm ci`, and Next.js standalone output; its runtime contains
only traced dependencies, static assets and public files. Backend uses Python 3.11,
`uv sync --locked --no-dev`, and a slim Debian runtime with OpenMP for FAISS/sklearn.
The existing lockfiles remain the dependency source of truth. BuildKit caches
package downloads and Next's build cache. Debian-based multi-architecture images
avoid Alpine/musl wheel compatibility issues. Neither Dockerfile forces amd64:
Apple Silicon builds native arm64 and Linux builds its host architecture.

Both services run as non-root, drop capabilities in Compose, and handle SIGTERM.
Backend runs one Uvicorn worker, binds `0.0.0.0`, and expands the hosting provider's
`PORT` at startup. Its healthcheck uses that same variable. Outside Compose:

```sh
docker build -f backend/Dockerfile -t risklens-backend .
docker run --rm -e PORT=8080 -p 127.0.0.1:8080:8080 risklens-backend
docker build -t risklens-frontend frontend
```

Supply durable storage and runtime environment settings on the target host.
Python/Node base tags intentionally receive security patches; dependency locks are
fixed, but image builds are not bit-for-bit reproducible. Pin approved base image
manifest digests if required by your release process and refresh them regularly.

## GitHub Actions

`.github/workflows/ci.yaml` runs on pushes, pull requests and manual dispatch:
locked Python installation and all pytest unit/integration tests; `npm ci`, ESLint,
TypeScript, Vitest auth/health tests, and a production Next build. It then builds
and runs both images on native Linux amd64 and arm64 runners, verifies health,
frontend/backend communication, unauthenticated API rejection, writable non-root
storage and a provider-assigned backend port. Cleanup removes only CI's containers
and volumes. Existing browser suites requiring configured auth are not substituted
with fake credentials or claimed to run by this workflow.

Optional GHCR publication runs only on a manual dispatch with `publish=true` on
the default branch, after all checks succeed. It publishes both architectures as
`ghcr.io/<owner>/<repository>-<service>:<commit-sha>` using `GITHUB_TOKEN` with
job-scoped `packages:write`. Set repository variables for public Supabase/Turnstile
build configuration when needed. Publication rebuilds with those public settings;
authenticated flows still require validation against your configured Supabase.
It does not deploy anything. Dependabot checks action and image updates weekly.

Action major versions were checked against the maintainers' documentation:
[checkout](https://github.com/actions/checkout),
[setup-node](https://github.com/actions/setup-node),
[setup-uv](https://github.com/astral-sh/setup-uv),
[Docker build](https://github.com/docker/build-push-action),
[Buildx](https://github.com/docker/setup-buildx-action),
[QEMU](https://github.com/docker/setup-qemu-action), and
[registry login](https://github.com/docker/login-action).

See [local validation results](CONTAINER_VALIDATION.md) for executed checks and remaining CI/auth validation boundaries.
