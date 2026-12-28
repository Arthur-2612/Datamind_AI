#!/bin/sh
# Liga a API na demonstração grátis (ADR-0024). Só o render.yaml usa este
# arquivo: no Docker Compose, quem cria as tabelas é o serviço "migrate".
set -eu

# Sem o segredo, qualquer pessoa falaria direto com a API e inventaria o
# próprio IP; sem o convite, qualquer pessoa gastaria a cota da IA.
: "${ORIGIN_SECRET:?Add it to the environment variables of this service}"
: "${REGISTRATION_CODE:?Add it to the environment variables of this service}"

alembic upgrade head

# Um processo só (ADR-0014). O Render escolhe a porta e avisa em PORT.
exec uvicorn app.main:create_app --factory \
  --host 0.0.0.0 --port "${PORT:-8000}" --proxy-headers --no-server-header
