# syntax=docker/dockerfile:1
# Build from the repository root: docker build -f backend/Dockerfile .
ARG PYTHON_VERSION=3.11-slim-bookworm
FROM ghcr.io/astral-sh/uv:0.13.1 AS uv
FROM python:${PYTHON_VERSION} AS dependencies
COPY --from=uv /uv /usr/local/bin/uv
WORKDIR /app/backend
ENV UV_LINK_MODE=copy UV_COMPILE_BYTECODE=1
COPY backend/pyproject.toml backend/uv.lock ./
RUN --mount=type=cache,target=/root/.cache/uv \
    uv sync --locked --no-dev --no-install-project --no-editable --python /usr/local/bin/python

FROM python:${PYTHON_VERSION} AS runtime
# FAISS/scikit-learn wheels require the OpenMP runtime, but no compiler.
RUN apt-get update && apt-get install -y --no-install-recommends libgomp1 \
    && rm -rf /var/lib/apt/lists/* \
    && groupadd --gid 10001 app && useradd --uid 10001 --gid app --create-home app
WORKDIR /app/backend
ENV PATH="/app/backend/.venv/bin:$PATH" PYTHONUNBUFFERED=1 PYTHONDONTWRITEBYTECODE=1 PORT=8000 \
    DATABASE_URL=sqlite:////app/backend/data/risklens.db WORKSPACE_DATA_DIR=/app/backend/data/workspaces
COPY --from=dependencies /app/backend/.venv ./.venv
COPY backend/app ./app
COPY policies /app/policies
RUN mkdir -p data/workspaces && chown -R app:app data
USER app
EXPOSE 8000
HEALTHCHECK --interval=30s --timeout=5s --start-period=30s --retries=3 \
  CMD python -c "import os,urllib.request; urllib.request.urlopen('http://127.0.0.1:'+os.environ['PORT']+'/healthz', timeout=4)"
CMD ["sh", "-c", "exec uvicorn app.main:app --host 0.0.0.0 --port \"${PORT:-8000}\" --workers 1 --no-proxy-headers"]
