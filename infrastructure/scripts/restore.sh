#!/usr/bin/env bash
# Restaura um backup feito pelo backup.sh (ADR-0021).
#
#   infrastructure/scripts/restore.sh <pasta do backup> [--yes]
#
# SUBSTITUI o banco e os arquivos atuais pelos do backup. A API e o site ficam
# parados enquanto roda. Sem --yes, pede confirmação antes.
#
# No fim, o "docker compose up -d" roda as migrations: um backup de uma versão
# mais antiga é atualizado sozinho.
set -euo pipefail

if [[ $# -lt 1 ]]; then
  echo "Usage: $0 <backup folder> [--yes]" >&2
  exit 2
fi
source_dir="$(cd "$1" && pwd)"
cd "$(dirname "$0")/../.."

echo "Checking the backup files..."
(cd "$source_dir" && sha256sum --check --quiet SHA256SUMS)

if [[ "${2:-}" != "--yes" ]]; then
  echo "This replaces ALL current data with the backup in $source_dir."
  read -r -p "Type 'restore' to continue: " answer
  [[ "$answer" == "restore" ]] || { echo "Cancelled."; exit 1; }
fi

echo "Stopping the API and the site..."
# Sem o overlay de produção não existe o serviço "caddy".
docker compose stop caddy frontend api 2>/dev/null || docker compose stop frontend api
docker compose up -d --wait postgres

echo "Restoring the database..."
# Apaga e recria o banco, depois carrega a cópia numa transação só: se algo
# falhar no meio, nada fica pela metade.
docker compose exec -T postgres sh -c '
  set -e
  dropdb --force --if-exists --username="$POSTGRES_USER" "$POSTGRES_DB"
  createdb --username="$POSTGRES_USER" --owner="$POSTGRES_USER" "$POSTGRES_DB"
  pg_restore --no-owner --exit-on-error --single-transaction \
    --username="$POSTGRES_USER" --dbname="$POSTGRES_DB"
' < "$source_dir/database.dump"

echo "Restoring the uploaded files..."
docker compose run --rm --no-deps -T --entrypoint sh api -c '
  set -e
  find /data/storage -mindepth 1 -delete
  tar -xzf - -C /data/storage
' < "$source_dir/storage.tar.gz"

echo "Starting everything again..."
docker compose up -d --wait
echo "Restore finished."
