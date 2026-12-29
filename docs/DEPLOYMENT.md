# Zero-cost portfolio deployment

This repository is configured for a Vercel Hobby Next.js frontend and a Render
Free Docker FastAPI service. The Render Blueprint is [`../render.yaml`](../render.yaml).
Do not select an upgraded plan, persistent disk, paid add-on, or automatic scaling.

## Service limits and data behavior

- Vercel Hobby is free for personal projects and includes monthly allowances
  (currently 100 GB Fast Data Transfer, 1 million CDN requests, 1 million
  Function invocations, 4 CPU-hours, and 360 GB-hours provisioned memory).
  Exceeding included usage pauses the relevant feature; it does not silently
  become a paid service. Check the [current Hobby limits](https://vercel.com/docs/plans/hobby)
  before deployment.
- Render Free web services sleep after 15 minutes without inbound traffic and
  usually need about one minute to start on the next request. Each workspace
  gets 750 free instance-hours each calendar month. Free services have an
  ephemeral filesystem, can restart, and have no persistent disks. See
  [Render Free limits](https://render.com/docs/free).
- Render Free Postgres is limited to 1 GB and expires after 30 days. It is not
  enabled here because it cannot provide durable portfolio data.
- The backend uses SQLite for workspace data. The no-login demo's synthetic
  dataset and fictional policy text are checked into the frontend as static
  source data, so redeploying recreates that demo reproducibly. Backend-local
  workspace edits are ephemeral on Render and can disappear on sleep, restart,
  or deploy. Do not enter real or confidential financial data.

## GitHub

The source repository must be public for this portfolio configuration. Keep
GitHub Actions enabled. The existing workflow runs backend and frontend checks
and container smoke checks on pushes and pull requests. Vercel and Render each
connect to the `main` branch and deploy from their Git integrations after a
successful repository update. Do not place provider credentials in GitHub
source or workflow files.

## Render backend

1. In Render, choose **New > Blueprint** and connect this repository.
2. Confirm `risklens-ai-api` is assigned the **Free** instance type. The
   checked-in blueprint uses Docker, `backend/Dockerfile`, repository-root build
   context, one Uvicorn worker, `/healthz`, SQLite, and conservative request
   limits. No hosted Postgres is provisioned.
3. Keep `LLM_PROVIDER=none`, `EMBEDDING_PROVIDER=local_hash`, and
   `CORS_ORIGINS=[]`. The frontend calls the API through its server-side
   same-origin proxy, so browser CORS is not needed. No API key is needed for
   deterministic risk rules or local lexical policy retrieval.
4. Deploy and copy the service origin, such as `https://risklens-ai-api.onrender.com`.
   Check `https://<service-origin>/healthz`, `/docs`, and `/openapi.json`.
5. If a provider key is configured later, add it only as a Render secret, keep
   provider usage bounded, and review the provider's own quota and billing
   settings. This repository does not assume a free LLM quota.

## Vercel frontend

1. Import the same GitHub repository into a personal Vercel Hobby account.
   Hobby Git integration is for personal repositories; organization-owned
   repositories have a plan restriction.
2. Set **Root Directory** to `frontend` and leave “Include files outside the
   root directory” enabled. Select Next.js, set the production build command to
   `npm run build`, and leave the output directory at its framework default.
3. Set these environment variables for Production (and Preview if desired):

   ```text
   SITE_URL=https://<your-vercel-project>.vercel.app
   API_BASE_URL=https://<your-render-service>.onrender.com
   ```

   `API_BASE_URL` is server-only. Never name it `NEXT_PUBLIC_*`. No Supabase
   values are required for the public landing page and static demo. Authenticated
   workspace routes remain unavailable until Supabase is deliberately configured.
4. Deploy. Confirm the landing page and `/demo` load without contacting Render,
   then check the deployed `/healthz` and `/docs` on the Render origin.

## Current demo scope

The public `/demo` page is an immediate, no-login static walkthrough containing
fictional transaction examples, sample findings, control explanations, and the
fictional policy text. It does not upload CSVs, mutate transactions, or invoke
an LLM. The full interactive transaction review, CSV upload, findings, policy
retrieval, and assistant are in an authenticated workspace and require a
configured Supabase project. This boundary avoids exposing tenant data or
unauthenticated mutation endpoints. Do not represent the static page as an
interactive AI demonstration.

## Verification after provider setup

Record the exact public Vercel URL and Render URL in the README only after both
services are deployed and checked. Verify `/`, `/demo`, a mobile viewport,
Render `/healthz`, `/docs`, and a request to the Vercel API proxy with the
backend asleep. The proxy is expected to return a bounded 503 with `Retry-After`
if Render has not started yet; retry after the cold start. Do not use periodic
traffic to prevent sleep. Authenticated CSV and AI workflows require configured
Supabase and, for model-generated text, a separately configured provider key.
