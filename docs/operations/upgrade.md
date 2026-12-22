# Atualizar e voltar atrás

## Atualizar para uma versão nova

1. Faça um backup (é ele que permite voltar atrás):

   ```bash
   infrastructure/scripts/backup.sh
   ```

2. Anote a versão atual, para saber para onde voltar:

   ```bash
   git rev-parse HEAD
   ```

3. Baixe a versão nova:

   ```bash
   git pull origin main
   ```

4. Compare o `.env` com o `.env.example`: uma variável nova aparece lá com o
   valor padrão e um comentário.

5. Reconstrua e ligue:

   ```bash
   docker compose up -d --build --wait
   ```

   O `migrate` roda sozinho antes da API e ajusta o banco. Se uma migration
   falhar, a API e o site não sobem: veja o erro com
   `docker compose logs migrate` e volte atrás.

6. Confira:

   ```bash
   infrastructure/scripts/smoke-test.sh https://dados.exemplo.com
   ```

Durante o passo 5 o site fica fora do ar por alguns segundos. Uma análise em
andamento é interrompida e aparece como `failed`; rode de novo depois.

## Voltar atrás

Não use `alembic downgrade` em produção: desfazer uma migration pode apagar
colunas com dados. Volte o código **e** os dados juntos:

1. Volte o código para a versão anotada:

   ```bash
   git checkout <versão anotada>
   ```

2. Reconstrua as imagens dessa versão:

   ```bash
   docker compose build
   ```

3. Restaure o backup feito antes da atualização:

   ```bash
   infrastructure/scripts/restore.sh backups/<pasta do backup>
   ```

O que foi feito entre a atualização e a volta se perde. Por isso, decida
logo: o teste de fumaça do passo 6 é o momento.

## Atualizar as imagens de base

Os `Dockerfile` e o Compose usam a versão principal das imagens
(`python:3.12-slim`, `postgres:16-alpine`, `caddy:2-alpine`...). Para trazer
as correções de segurança delas sem mudar o código:

```bash
docker compose build --pull
```

```bash
docker compose pull postgres redis caddy
```

```bash
docker compose up -d --wait
```

Mudar a versão principal do PostgreSQL (de 16 para 17, por exemplo) **não**
é uma atualização comum: os arquivos do banco mudam de formato. Faça com
backup e restauração num volume novo.
