# 03 — Estrutura de diretórios

Refinamento da estrutura da especificação (seção 18). Diferenças estão
marcadas com **(+)** e justificadas no final.

```
Datamind_AI/
├── .claude/skills/                 # Skills do Claude Code para o projeto
├── .github/workflows/              # (+) CI: lint, tipos, testes, build
├── CLAUDE.md                       # (+) Regras para o Claude Code neste repo
├── README.md
├── docker-compose.yml              # Desenvolvimento
├── docker-compose.prod.yml         # (+) Produção (Docker é o alvo final)
├── .env.example
│
├── backend/
│   ├── pyproject.toml              # (+) Fonte da verdade das dependências (uv)
│   ├── uv.lock
│   ├── requirements.txt            # Exportado do lock (não editar)
│   ├── alembic.ini
│   ├── migrations/
│   ├── app/
│   │   ├── main.py                 # Fábrica da aplicação FastAPI
│   │   ├── core/                   # config, logging, security, errors, context
│   │   ├── database/               # engine, sessão, base declarativa
│   │   ├── models/                 # ORM SQLAlchemy
│   │   ├── schemas/                # Pydantic de API
│   │   ├── repositories/           # Acesso a dados com escopo de dono
│   │   ├── services/               # Regras de negócio e transações
│   │   ├── api/
│   │   │   ├── deps.py             # Dependências (usuário atual, sessão, CSRF)
│   │   │   └── v1/                 # Routers por recurso
│   │   ├── infrastructure/         # (+) storage, redis, job queue, mailer, llm resolver
│   │   ├── data_engine/            # (+) ingest, parsing, profiling, cleaning (puro)
│   │   ├── ml_engine/              # (+) pipelines, treino, avaliação, registro (puro)
│   │   ├── tools/                  # Ferramentas tipadas dos agentes, por domínio
│   │   │   ├── registry.py
│   │   │   ├── data_engineering/
│   │   │   ├── analysis/
│   │   │   ├── statistics/
│   │   │   ├── ml/
│   │   │   ├── anomaly/
│   │   │   ├── visualization/
│   │   │   └── reporting/
│   │   ├── agents/
│   │   │   ├── base.py             # AgentSpec, contratos, fábrica ADK
│   │   │   ├── contracts.py        # ExecutionPlan, TaskInput, AgentOutput...
│   │   │   ├── orchestrator/       # agent.py + prompts/v1.md
│   │   │   ├── data_engineer/
│   │   │   ├── data_analyst/
│   │   │   ├── statistician/
│   │   │   ├── ml_engineer/
│   │   │   ├── anomaly_detection/
│   │   │   ├── visualization/
│   │   │   └── report/
│   │   ├── orchestration/          # (+) PlanValidator, templates, ExecutionEngine, eventos
│   │   └── workers/                # Entrypoint do worker e handlers de jobs
│   └── tests/
│       ├── unit/                   # Engines e ferramentas, sem banco
│       ├── integration/            # Serviços + PostgreSQL + Redis reais
│       ├── api/                    # Endpoints via httpx
│       ├── agents/                 # Orquestração com FakeLlm
│       └── fixtures/datasets/      # Datasets controlados com propriedades conhecidas
│
├── frontend/
│   ├── package.json
│   ├── next.config.ts
│   ├── src/
│   │   ├── app/                    # Rotas: (auth)/, (app)/
│   │   ├── components/             # ui/ (base), layout/, states/, charts/
│   │   ├── features/               # auth, projects, datasets, analyses, agents, models, reports
│   │   ├── hooks/
│   │   ├── services/               # Cliente HTTP, SSE, chamadas por recurso
│   │   ├── lib/                    # utilitários, formatação
│   │   ├── types/                  # api.d.ts gerado do OpenAPI
│   │   └── styles/                 # tokens.css, globals.css
│   ├── tests/                      # Vitest
│   └── e2e/                        # Playwright
│
├── infrastructure/
│   ├── docker/                     # Dockerfiles: backend (api/worker), frontend
│   └── scripts/                    # entrypoints, seed, backup
│
├── docs/
│   ├── architecture/  agents/  api/  database/  decisions/
│   ├── frontend/                   # (+)
│   ├── planning/                   # (+) backlog, critérios, riscos
│   └── development/                # (+) git workflow, commits, histórico, contribuição
│
└── datasets/                       # Datasets de exemplo públicos e pequenos para demonstração
```

## Justificativas das diferenças

| Mudança | Motivo |
|---|---|
| Sem `infrastructure/gcp/` | GCP fora do escopo (ADR-0002). |
| `pyproject.toml` + `uv.lock` | Builds reprodutíveis (ADR-0003); `requirements.txt` continua existindo, exportado. |
| `app/infrastructure/` | Integrações externas isoladas atrás de interfaces (storage, fila, LLM, e-mail), trocáveis em testes. |
| `app/data_engine/` e `app/ml_engine/` | Cálculo puro separado das ferramentas: as ferramentas validam, autorizam e registram; os engines calculam. Ingest e treino também são usados fora dos agentes. |
| `app/orchestration/` | O executor de DAG é código determinístico, não um agente (ADR-0005). |
| `docker-compose.prod.yml` | A entrega final é Docker. |
| `docs/planning`, `docs/development`, `docs/frontend` | Exigidos pelas seções 22, 26 e 11 da especificação. |
