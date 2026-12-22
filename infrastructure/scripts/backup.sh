#!/usr/bin/env bash
# Backup do DataMind AI (ADR-0021): o banco de dados e os arquivos enviados.
#
#   infrastructure/scripts/backup.sh [pasta de destino]   (padrão: ./backups)
#
# Cria <destino>/<data e hora>/ com:
#   database.dump    pg_dump no formato "custom" (restaure com restore.sh)
#   storage.tar.gz   o volume "storage": uploads, versões dos datasets, modelos
#   SHA256SUMS       para conferir os dois arquivos antes de restaurar
#
# Roda com o sistema ligado: primeiro o banco, depois os arquivos. Um arquivo
# enviado no meio do caminho entra no .tar.gz sem linha no banco (fica
# sobrando, sem efeito); o contrário não acontece, porque o upload grava o
# arquivo antes da linha.
#
# O .env NÃO entra no backup (tem segredos): guarde-o à parte, em lugar seguro.
# Usa os mesmos arquivos do "docker compose" (COMPOSE_FILE no .env).
set -euo pipefail

# A pasta de destino é resolvida antes de mudar para a raiz do projeto, para
# que um caminho relativo valha a partir de onde o comando foi digitado.
if [[ $# -ge 1 ]]; then
  mkdir -p "$1"
  root="$(cd "$1" && pwd)"
fi
cd "$(dirname "$0")/../.."
root="${root:-$PWD/backups}"
target="$root/$(date -u +%Y%m%dT%H%M%SZ)"
mkdir -p "$target"
# A cópia tem dados de pessoas: só o dono da pasta pode ler.
chmod 700 "$target"

echo "Backing up the database..."
# As variáveis com $ escapado são lidas dentro do container do PostgreSQL.
docker compose exec -T postgres sh -c \
  'pg_dump --format=custom --username="$POSTGRES_USER" --dbname="$POSTGRES_DB"' \
  > "$target/database.dump"

echo "Backing up the uploaded files..."
# Um container temporário com a imagem da API lê o volume e manda o .tar.gz
# pela saída padrão; assim o arquivo é gravado pelo seu usuário, não pelo do
# container.
docker compose run --rm --no-deps -T --entrypoint tar api \
  -czf - -C /data/storage . \
  > "$target/storage.tar.gz"

(cd "$target" && sha256sum database.dump storage.tar.gz > SHA256SUMS)
chmod 600 "$target"/*

echo "Backup saved in $target"
du -sh "$target"/* | sed 's/^/  /'
