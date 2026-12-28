# syntax=docker/dockerfile:1.7
# DataMind AI backend: one image for the API and the migration job.

ARG PYTHON_VERSION=3.12
ARG UV_VERSION=0.11

FROM ghcr.io/astral-sh/uv:${UV_VERSION} AS uv

# --- Build: resolve the locked dependencies into a virtualenv -------------
FROM python:${PYTHON_VERSION}-slim-bookworm AS build
COPY --from=uv /uv /usr/local/bin/uv
ENV UV_COMPILE_BYTECODE=1 \
    UV_LINK_MODE=copy \
    UV_PYTHON_DOWNLOADS=never \
    UV_PROJECT_ENVIRONMENT=/opt/venv
WORKDIR /app

# Dependencies first so source changes do not invalidate this layer.
RUN --mount=type=cache,target=/root/.cache/uv \
    --mount=type=bind,source=pyproject.toml,target=pyproject.toml \
    --mount=type=bind,source=uv.lock,target=uv.lock \
    uv sync --frozen --no-dev --no-install-project

COPY . .
RUN --mount=type=cache,target=/root/.cache/uv \
    uv sync --frozen --no-dev

# --- Runtime: no build tools, no root ------------------------------------
FROM python:${PYTHON_VERSION}-slim-bookworm AS runtime
ENV PATH=/opt/venv/bin:$PATH \
    PYTHONDONTWRITEBYTECODE=1 \
    PYTHONUNBUFFERED=1 \
    STORAGE_ROOT=/data/storage

# Bibliotecas do sistema que o WeasyPrint usa para gerar PDFs (ADR-0018):
# Pango desenha o texto e a DejaVu é a fonte embutida nos relatórios.
RUN apt-get update \
    && apt-get install -y --no-install-recommends \
        libpango-1.0-0 libpangoft2-1.0-0 libharfbuzz-subset0 fonts-dejavu-core \
    && rm -rf /var/lib/apt/lists/*

RUN groupadd --system --gid 10001 datamind \
    && useradd --system --uid 10001 --gid datamind --home-dir /app datamind \
    && mkdir -p /data/storage \
    && chown datamind:datamind /data/storage

WORKDIR /app
COPY --from=build --chown=datamind:datamind /opt/venv /opt/venv
COPY --from=build --chown=datamind:datamind /app/app ./app
COPY --from=build --chown=datamind:datamind /app/migrations ./migrations
COPY --from=build --chown=datamind:datamind /app/alembic.ini ./alembic.ini
COPY --from=build --chown=datamind:datamind /app/start-demo.sh ./start-demo.sh

USER datamind
EXPOSE 8000

HEALTHCHECK --interval=15s --timeout=5s --start-period=20s --retries=3 \
    CMD ["python", "-c", "import urllib.request,sys; sys.exit(0 if urllib.request.urlopen('http://127.0.0.1:8000/health/live', timeout=3).status == 200 else 1)"]

# Forwarded client addresses are trusted only from FORWARDED_ALLOW_IPS (set by
# compose); the API is reachable only from the frontend on the internal network.
CMD ["uvicorn", "app.main:create_app", "--factory", "--host", "0.0.0.0", "--port", "8000", "--proxy-headers", "--no-server-header"]
