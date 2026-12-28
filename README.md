# DataMind AI

Plataforma de ciência e análise de dados com arquitetura multiagentes. O
usuário envia um dataset e faz perguntas em linguagem natural. São sete agentes
de IA: o Orchestrator monta o plano, cinco especialistas (Data Engineer, Data
Analyst, Statistician, Anomaly Detector e ML Engineer) explicam os resultados e
o Report Writer escreve o resumo. Os cálculos e os gráficos são feitos por
ferramentas em Python, que entregam resultados verificáveis e relatórios.

> **Status:** Fase 7 (qualidade, segurança e desempenho) concluída e aprovada. Já funcionam: cadastro, login e sessões; projetos; envio de CSV,
> XLSX, Parquet e JSON com perfil de cada coluna; limpeza de dados que cria
> uma nova versão do dataset sem alterar a anterior; análises exploratórias, de
> qualidade, estatísticas (testes de hipótese com tamanho de efeito), de
> anomalias e de machine learning (comparação de modelos ou agrupamento),
> todas calculadas por ferramentas Python, com gráficos e relatório; plano,
> interpretação e resumo conferido por agentes do Google ADK quando há um LLM
> (Gemini ou Claude) configurado; workspace com chat que inicia análises e
> acompanha cada passo ao vivo (SSE), plano em grafo e linha do tempo;
> monitoramento dos agentes; histórico com comparação de análises;
> relatórios em PDF e tabelas em CSV; registro de modelos com versões,
> previsões por formulário ou arquivo CSV e comparação de modelos;
> limites por pessoa, uso e custo do LLM com orçamento, telemetria opcional,
> retenção de dados excluídos e avaliação versionada dos agentes;
> stack Docker de produção com HTTPS, containers endurecidos e backup testado
> a cada push. Próximas fases no [backlog](docs/planning/backlog.md). Para
> entender o código do zero, comece pelo
> [guia de aprendizado](docs/aprendizado/README.md).

## Stack

- **Frontend:** Next.js 16 · React 19 · TypeScript · Tailwind CSS 4 · Radix · TanStack Query · React Hook Form + Zod · Plotly (gráficos)
- **Backend:** Python 3.12 · FastAPI · Pydantic · SQLAlchemy 2 (async) · Alembic
- **Agentes:** Google Agent Development Kit (provedores de LLM configuráveis)
- **Dados e ML:** pandas · NumPy · SciPy · scikit-learn · PyArrow
- **Infra:** PostgreSQL 16 · Redis 7 · Docker Compose · Caddy (HTTPS)

## Executar com Docker

Requer Docker com Compose v2.

```bash
cp .env.example .env
```

Preencha `POSTGRES_PASSWORD` e `JWT_SECRET_KEY` (32+ caracteres) no `.env`.
Para gerar a chave:

```bash
python3 -c "import secrets; print(secrets.token_urlsafe(48))"
```

```bash
docker compose up --build
```

Abra <http://localhost:3000>. O Compose sobe PostgreSQL, Redis, aplica as
migrations (`migrate`), inicia a API e o frontend, nessa ordem e com health
checks. Só a porta do frontend é publicada; ele encaminha `/api` para a API.

Configuração opcional no `.env`:

- **SMTP** (`SMTP_HOST` etc.): sem ele, em produção, a recuperação de senha
  fica desativada e a interface informa isso.
- **LLM** (`LLM_DEFAULT_MODEL` + `GEMINI_API_KEY` ou `ANTHROPIC_API_KEY`): sem
  chave, as análises usarão o planejador por regras (ADR-0006).
- Fora de `localhost`, sirva a aplicação por HTTPS: os cookies de sessão são
  `Secure`.

## Colocar em produção

Num servidor, use o complemento de produção: containers só de leitura e sem
privilégios, limites de CPU e memória, logs com tamanho máximo e o Caddy com
certificado HTTPS automático para o seu domínio.

```bash
docker compose -f docker-compose.yml -f docker-compose.prod.yml up -d --build --wait
```

O passo a passo está em [docs/operations/](docs/operations/deploy.md):
[instalar](docs/operations/deploy.md),
[backup e restauração](docs/operations/backup-restore.md),
[atualizar](docs/operations/upgrade.md) e
[variáveis](docs/operations/variables.md).

Para mostrar o projeto num link público sem pagar, com dados fictícios, há a
[demonstração grátis](docs/operations/demo.md) na Vercel, no Render e no Neon.

## Desenvolvimento local

Pré-requisitos: Python 3.12 com [uv](https://docs.astral.sh/uv/), Node.js 22
com pnpm (via `corepack enable`), PostgreSQL 16 e Redis 7 em execução.

Banco local esperado pelos padrões (usuário e senha `datamind`, com
permissão `CREATEDB` para os testes):

```bash
createdb -U datamind datamind
```

```bash
createdb -U datamind datamind_test
```

Backend (em `backend/`):

```bash
uv sync
```

```bash
uv run alembic upgrade head
```

```bash
uv run uvicorn app.main:create_app --factory --reload
```

Frontend (em `frontend/`), com a API em `http://localhost:8000`:

```bash
pnpm install
```

```bash
pnpm dev
```

## Testes e qualidade

Backend (em `backend/`): `uv run ruff check`, `uv run ruff format --check`,
`uv run mypy app`, `uv run pytest`.

Frontend (em `frontend/`): `pnpm lint`, `pnpm format:check`, `pnpm typecheck`,
`pnpm test`, `pnpm build`.

End-to-end (em `frontend/`, com PostgreSQL e Redis rodando e um banco
`datamind_e2e`): `pnpm build && pnpm e2e`. O Playwright sobe a API e o
servidor standalone do Next sozinho. Para usar um Chromium já instalado,
defina `PLAYWRIGHT_CHROMIUM_PATH`; caso contrário, rode
`pnpm exec playwright install chromium` uma vez.

Depois de mudar a API, regenere os tipos do frontend com `pnpm generate:api`
(o CI falha se eles estiverem desatualizados).

## Documentação

Arquitetura, decisões (ADRs) e plano de implementação estão em
[`docs/`](docs/README.md). Fluxo Git e convenções em
[`docs/development`](docs/development/CONTRIBUTING.md).
