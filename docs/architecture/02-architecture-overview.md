# 02 — Proposta de arquitetura

> Decisões detalhadas em [`docs/decisions`](../decisions/README.md).

## 1. Visão geral

O DataMind AI é um **monólito modular** (ADR-0001) com dois processos Python que
compartilham o mesmo código, um frontend Next.js e dois serviços de estado.

| Processo / serviço   | Responsabilidade                                                                                      |
| -------------------- | ----------------------------------------------------------------------------------------------------- |
| `frontend` (Next.js) | Interface, roteamento, cache de dados no cliente. Encaminha `/api/*` para a API pela mesma origem.    |
| `api` (FastAPI)      | Autenticação, autorização, CRUD, upload, leitura de resultados, SSE. Nunca executa análises.          |
| `worker`             | Reivindica jobs, executa ingest de datasets e análises multiagentes, treina modelos, gera relatórios. |
| `postgres`           | Fonte de verdade: entidades, estado das execuções, eventos, fila de jobs.                             |
| `redis`              | Efêmero: pub/sub de eventos, cache de perfis, rate limiting.                                          |
| volume `storage`     | Arquivos originais, versões Parquet, modelos, relatórios e exportações.                               |

## 2. Diagrama de componentes

```mermaid
flowchart LR
    subgraph Client["Navegador"]
        UI["Next.js UI<br/>TanStack Query · SSE client"]
    end

    subgraph Web["frontend (container)"]
        NEXT["Next.js server<br/>rewrite /api → api:8000"]
    end

    subgraph API["api (container)"]
        direction TB
        ROUTES["API routers<br/>/api/v1/*"]
        AUTHZ["Auth & authorization<br/>JWT · CSRF · rate limit"]
        SVC["Domain services<br/>projects · datasets · analyses · models · reports"]
        REPO["Repositories<br/>SQLAlchemy 2"]
        SSE["SSE event stream"]
        ROUTES --> AUTHZ --> SVC --> REPO
        ROUTES --> SSE
    end

    subgraph Worker["worker (container)"]
        direction TB
        JOBS["Job runner<br/>SKIP LOCKED · heartbeat"]
        INGEST["Dataset ingest<br/>parse · validate · Parquet"]
        ENGINE["ExecutionEngine<br/>DAG · timeouts · retries · cancel"]
        AGENTS["ADK agents<br/>Orchestrator + 7 specialists"]
        TOOLS["Tool registry<br/>typed Python tools"]
        POOL["Process pool<br/>rlimits for heavy tools"]
        DS["Data & ML engine<br/>pandas · scipy · statsmodels<br/>sklearn · xgboost · plotly"]
        JOBS --> INGEST
        JOBS --> ENGINE --> AGENTS --> TOOLS --> POOL --> DS
    end

    PG[("PostgreSQL<br/>entities · state · events · jobs")]
    RD[("Redis<br/>pub/sub · cache · rate limit")]
    FS[["Storage volume<br/>originals · versions · models · reports"]]
    LLM{{"LLM provider<br/>Gemini (default) · Claude · others"}}

    UI -->|HTTPS same origin| NEXT --> ROUTES
    UI -.->|EventSource| SSE
    REPO --> PG
    SSE --> PG
    SSE --> RD
    AUTHZ --> RD
    SVC --> FS
    JOBS --> PG
    ENGINE --> PG
    ENGINE -->|publish events| RD
    TOOLS --> FS
    AGENTS -->|HTTPS| LLM
```

## 3. Camadas do backend

```mermaid
flowchart TB
    api["app/api<br/>routers, dependencies, HTTP errors"]
    schemas["app/schemas<br/>Pydantic request/response"]
    services["app/services<br/>business rules, transactions, authorization"]
    repos["app/repositories<br/>queries scoped by owner"]
    models["app/models<br/>SQLAlchemy ORM"]
    agents["app/agents<br/>ADK agents, prompts, contracts"]
    orchestration["app/orchestration<br/>planner validation, ExecutionEngine, events"]
    tools["app/tools<br/>typed deterministic tools"]
    engine["app/data_engine · app/ml_engine<br/>pure computations"]
    core["app/core<br/>config, logging, security, errors"]
    infra["app/infrastructure<br/>storage, redis, llm resolver, mailer, job queue"]

    api --> schemas
    api --> services
    services --> repos --> models
    services --> infra
    orchestration --> services
    orchestration --> agents --> tools --> engine
    tools --> infra
    core -.-> api & services & agents & tools
```

Regras:

- **`api`** converte HTTP ↔ chamadas de serviço. Sem regra de negócio.
- **`services`** é o único lugar com transações e autorização por recurso.
- **`repositories`** recebem sempre o escopo (`user_id`) e o aplicam na query:
  um recurso de outro usuário retorna **404**, nunca 403, para não revelar existência.
- **`tools`** e **engines** são funções puras e tipadas, testáveis sem banco.
- **`agents`** decidem e interpretam; **não calculam**.

## 4. Fluxos principais

### 4.1 Upload e ingest de dataset

```mermaid
sequenceDiagram
    autonumber
    participant U as Usuário
    participant A as api
    participant S as Storage
    participant P as PostgreSQL
    participant W as worker
    U->>A: POST /projects/{id}/datasets (multipart)
    A->>A: valida tamanho, extensão, assinatura
    A->>S: grava original com nome interno (stream)
    A->>P: INSERT dataset(status=uploaded) + job(ingest) [1 transação]
    A-->>U: 202 Accepted {dataset_id, status}
    W->>P: reivindica job (SKIP LOCKED)
    W->>S: lê original com limites
    W->>W: parse · inferência de tipos · perfil
    W->>S: grava versão 1 (Parquet)
    W->>P: dataset_version v1 + schema/profile, status=ready
    U->>A: GET /datasets/{id} (polling leve via TanStack Query)
```

### 4.2 Análise multiagente

```mermaid
sequenceDiagram
    autonumber
    participant U as Usuário
    participant A as api
    participant P as PostgreSQL
    participant R as Redis
    participant W as worker / ExecutionEngine
    participant L as LLM
    U->>A: POST /projects/{id}/analyses {prompt, dataset_id}
    A->>P: analysis(pending) + job [1 transação]
    A-->>U: 202 {analysis_id}
    U->>A: GET /analyses/{id}/events (SSE)
    W->>P: reivindica job · status=planning · evento
    W->>L: Orchestrator → ExecutionPlan
    W->>W: valida plano (DAG, ferramentas, colunas, limites)
    W->>P: grava plano e agent_tasks · status=running
    loop para cada tarefa pronta (paralelo limitado)
        W->>L: especialista escolhe ferramentas
        W->>W: ferramenta calcula (process pool)
        W->>P: agent_execution + analysis_result + evento
        W->>R: publish evento
        R-->>A: evento
        A-->>U: SSE event
    end
    W->>P: Report · status=completed · evento final
```

## 5. Contratos transversais

- **Formato de erro único** (todas as respostas 4xx/5xx):
  `{"error": {"code": "dataset_not_found", "message": "...", "details": {...}, "request_id": "..."}}`.
- **Paginação por cursor** em listas (`?limit=&cursor=`), com `next_cursor`.
- **Correlação:** `X-Request-ID` em toda requisição; `request_id`, `user_id`,
  `project_id`, `analysis_id` e `agent_execution_id` presentes nos logs via
  `contextvars`.
- **Idempotência:** `POST` de criação de análise aceita `Idempotency-Key`.

## 6. Configuração e limites

Tudo configurável por variável de ambiente (Pydantic Settings), com padrões
documentados no `.env.example`. **A lista revisada, com o que existe de fato
no código, está em [`docs/development/limits.md`](../development/limits.md)**
(Fase 7). A tabela abaixo é o plano original; algumas variáveis mudaram de
nome ou não foram implementadas, e o documento de limites explica cada uma.

| Variável                                      | Padrão            | Uso                                                                                                                                                                                                       |
| --------------------------------------------- | ----------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `UPLOAD_MAX_BYTES`                            | 200 MB            | Tamanho máximo de arquivo                                                                                                                                                                                 |
| `DATASET_MAX_ROWS` / `DATASET_MAX_COLUMNS`    | 5 000 000 / 1 000 | Limites de ingest                                                                                                                                                                                         |
| `ANALYSIS_TIMEOUT_SECONDS`                    | 900               | Duração máxima de uma análise                                                                                                                                                                             |
| `TASK_TIMEOUT_SECONDS`                        | 300               | Duração máxima de uma tarefa                                                                                                                                                                              |
| `TASK_MAX_RETRIES`                            | 2                 | Tentativas por tarefa                                                                                                                                                                                     |
| `ANALYSIS_MAX_TASKS` / `ANALYSIS_MAX_AGENTS`  | 20 / 8            | Tamanho do plano                                                                                                                                                                                          |
| `ANALYSIS_MAX_PARALLEL_TASKS`                 | 3                 | Paralelismo dentro de uma análise                                                                                                                                                                         |
| `LLM_MAX_TOKENS_PER_ANALYSIS`                 | 200 000           | Orçamento de tokens                                                                                                                                                                                       |
| `TOOL_MAX_MEMORY_MB` / `TOOL_MAX_CPU_SECONDS` | 2048 / 240        | Limites de processo filho                                                                                                                                                                                 |
| `WORKER_CONCURRENCY`                          | 2                 | Jobs simultâneos por worker                                                                                                                                                                               |
| `LLM_DEFAULT_MODEL`                           | _(vazio)_         | Modelo padrão, ex. um modelo Gemini atual; sobrescrito por agente com `AGENT_<NOME>_MODEL`. Vazio = modo sem LLM (ADR-0006). O modelo recomendado é escolhido na Fase 3, após validar com uma chave real. |

## 7. Observabilidade

- Logs JSON estruturados (`structlog`) com os ids de correlação.
- Métricas por execução de agente persistidas: duração, tokens de entrada/saída,
  custo estimado (tabela de preços configurável), tentativas, ferramenta usada.
- Instrumentação **OpenTelemetry** opcional (`OTEL_EXPORTER_OTLP_ENDPOINT`):
  desligada por padrão, ligada sem mudança de código.
- `GET /health/live` e `GET /health/ready` (banco, Redis, storage) para os
  health checks do Docker.

## 8. Segurança (resumo)

Detalhes nas ADRs 0008 e 0011 e em `docs/planning/risks.md`.

- Isolamento por dono em toda query; testes automatizados de acesso cruzado.
- Conteúdo de datasets é **dado não confiável**: valores entram no prompt
  apenas como resultados de ferramentas resumidos, dentro de delimitadores, com
  instrução explícita de não seguir instruções contidas nos dados.
- O LLM não tem acesso a SQL, sistema de arquivos ou rede: só às ferramentas
  do seu papel, com parâmetros validados.
- Rate limiting por usuário e IP (Redis), CORS restrito, cabeçalhos de segurança
  (CSP, `X-Content-Type-Options`, `Referrer-Policy`).
- Auditoria em `audit_logs` para login, exclusões, aprovações, exportações e
  previsões.
