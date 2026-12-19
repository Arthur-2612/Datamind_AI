# Como contribuir

## Pré-requisitos

- Docker e Docker Compose (caminho recomendado), ou
- Python 3.12 + [uv](https://docs.astral.sh/uv/), Node.js 22 + pnpm 10,
  PostgreSQL 16 e Redis 7 locais.

As instruções de execução serão adicionadas ao README na Fase 1.

## Fluxo

1. Leia `docs/architecture/02-architecture-overview.md` e as ADRs relevantes.
2. Crie uma branch a partir de `develop` seguindo o [GIT_WORKFLOW](GIT_WORKFLOW.md).
3. Escreva código e testes juntos. Commits seguem a
   [COMMIT_CONVENTION](COMMIT_CONVENTION.md).
4. Rode as verificações antes de integrar:
   - Backend: `uv run ruff check`, `uv run ruff format --check`, `uv run mypy app`, `uv run pytest`
   - Frontend: `pnpm lint`, `pnpm typecheck`, `pnpm test`, `pnpm build`
5. Integre em `develop` com `--no-ff` somente com tudo verde.

## Regras do projeto

- Nunca invente números, métricas ou resultados; todo cálculo vem de ferramenta real.
- Nunca exiba dados fictícios na interface; use estados vazios.
- Nunca use `eval`/`exec` com conteúdo de usuários ou de LLMs.
- Toda consulta a recurso do usuário passa pelo escopo do dono.
- Decisões que mudam arquitetura, segurança, custo ou escopo viram ADR e são
  aprovadas antes da implementação.
