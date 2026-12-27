# Backlog técnico e plano de implementação

Cada fase é desenvolvida em branches `feature/*`, `fix/*`, `test/*`,
`refactor/*` ou `docs/*` criados a partir de `develop` e integrados com merge
`--no-ff` após testes verdes (ver [GIT_WORKFLOW](../development/GIT_WORKFLOW.md)).
Ao fim de cada fase, `develop` é integrado em `main` com uma tag `v0.N.0`.

A coluna **Commits** é uma estimativa de unidades lógicas, não uma cota.

## Visão geral

| Fase | Entrega | Branches principais | Commits (est.) |
|---|---|---|---:|
| 0 | Arquitetura aprovada | `docs/phase-0-architecture` | 20 |
| 1 | Aplicação inicial com autenticação, Docker e CI | `feature/backend-foundation`, `feature/database-foundation`, `feature/authentication`, `feature/frontend-foundation`, `feature/design-system`, `feature/auth-ui`, `feature/docker-compose`, `ci/github-actions` | 40 |
| 2 | Gestão de projetos e datasets | `feature/projects`, `feature/object-storage`, `feature/job-queue`, `feature/dataset-upload`, `feature/dataset-ingest`, `feature/dataset-profiling`, `feature/dataset-explorer-ui`, `feature/overview-dashboard` | 32 |
| 3 | Primeira análise multiagente | `feature/agent-foundation`, `feature/data-engineering-tools`, `feature/data-analysis-tools`, `feature/execution-engine`, `feature/orchestrator-agent`, `feature/analysis-api` | 34 |
| 4 | Equipe completa de especialistas | `feature/statistics-tools`, `feature/anomaly-detection`, `feature/ml-engine`, `feature/visualization-agent`, `feature/report-agent` | 34 |
| 5 | Experiência de execução | `feature/analysis-events-sse`, `feature/analysis-workspace`, `feature/agent-monitoring`, `feature/analysis-results-ui`, `feature/conversations`, `feature/history` | 26 |
| 6 | Relatórios e modelos | `feature/report-export`, `feature/model-registry`, `feature/predictions`, `feature/model-comparison` | 16 |
| 7 | Qualidade e segurança | `security/hardening`, `test/e2e-flows`, `feature/observability`, `test/agent-evaluation`, `perf/large-datasets` | 18 |
| 8 | Docker de produção | `feature/production-docker`, `docs/operations` | 8 |
| | | **Total estimado** | **~228** |

---

## Fase 1 — Foundation

**Objetivo:** usuário cria conta, faz login e vê o shell da aplicação, tudo
rodando com `docker compose up`, com CI verde.

| # | Item | Detalhes |
|---|---|---|
| 1.1 | Projeto backend | `pyproject.toml` (uv), Ruff, MyPy strict, Pytest, estrutura de pacotes. |
| 1.2 | Configuração | Pydantic Settings, `.env.example`, validação de variáveis obrigatórias. |
| 1.3 | Logging e erros | structlog JSON, `X-Request-ID`, contexto de correlação, handler de erros padronizado. |
| 1.4 | App FastAPI | Fábrica, CORS restrito, cabeçalhos de segurança, `/health/live` e `/health/ready`. |
| 1.5 | Banco | Engine async, sessão por requisição, base declarativa com convenções de nomes, UUIDv7. |
| 1.6 | Alembic | Configuração async, migration inicial `users`, `user_sessions`, `password_reset_tokens`, `audit_logs`. |
| 1.7 | Segurança | Argon2id, JWT de acesso, refresh opaco com rotação e detecção de reuso, CSRF double submit. |
| 1.8 | Endpoints de auth | register, login, refresh, logout, me, forgot/reset, sessões. |
| 1.9 | Rate limiting | Redis, por IP em login/registro. |
| 1.10 | Testes backend | Unitários de segurança; integração de auth com PostgreSQL e Redis reais. |
| 1.11 | Projeto frontend | Next.js 16, TypeScript strict, ESLint, Prettier, Vitest, Playwright. |
| 1.12 | Design tokens | `tokens.css` escuro/claro, Tailwind `@theme`, teste de contraste. |
| 1.13 | Componentes base | shadcn adaptado: Button, Input, Dialog, Tabs, Table, Badge, Toast, Skeleton... |
| 1.14 | Estados | EmptyState, ErrorState, LoadingState, ConfirmationDialog. |
| 1.15 | Shell | AppSidebar recolhível, AppHeader, PageHeader, alternância de tema. |
| 1.16 | Cliente de API | Tipos gerados do OpenAPI, fetch com CSRF, refresh automático em 401, TanStack Query. |
| 1.17 | Telas de auth | Login, cadastro, recuperação, redefinição (RHF + Zod), proteção de rotas. |
| 1.18 | Docker | Dockerfiles multi-stage, Compose com api, worker (esqueleto), frontend, postgres, redis, migrate, health checks, volumes. |
| 1.19 | CI | GitHub Actions: Ruff, MyPy, Pytest (serviços postgres/redis), ESLint, `tsc`, Vitest, build do Next, build das imagens. |
| 1.20 | Docs | README de setup, DEVELOPMENT_HISTORY. |

**Pronto quando:** fluxo cadastro → login → shell → logout funciona no
navegador e no Playwright; CI verde; `docker compose up` sobe tudo saudável.

## Fase 2 — Data Management

| # | Item | Detalhes |
|---|---|---|
| 2.1 | Projetos | Modelo + migration, CRUD com exclusão lógica, isolamento, testes de acesso cruzado. |
| 2.2 | Storage | Interface `ObjectStorage`, `LocalFileStorage` com proteção contra *path traversal*, escrita em streaming. |
| 2.3 | Processamento em segundo plano | `BackgroundTasks` do FastAPI com status no banco e recuperação ao reiniciar (ADR-0014). A fila com worker fica para a Fase 3. |
| 2.4 | Upload | Endpoint multipart com validações (tamanho, extensão, assinatura, macros), checksum, status. |
| 2.5 | Ingest | Parsers CSV (detecção de delimitador/encoding), XLSX, Parquet, JSON; limites; normalização de colunas; versão 1 em Parquet. |
| 2.6 | Profiling | Tipos semânticos, nulos, cardinalidade, estatísticas, histogramas, top valores, alertas de qualidade. |
| 2.7 | Endpoints | Lista, detalhe, preview paginado, perfil, versões, exclusão. |
| 2.8 | UI Projetos | Lista, criar/editar/excluir, página do projeto. |
| 2.9 | UI Datasets | Upload drag-and-drop com progresso, lista, status de processamento. |
| 2.10 | Dataset Explorer | Preview virtualizado, schema, estatísticas, valores ausentes, distribuições, qualidade. |
| 2.11 | Overview | Contadores reais, recentes, atividade, ação rápida, estados vazios. |
| 2.12 | Testes | Datasets de fixture com propriedades conhecidas; E2E projeto → upload → perfil. |

**Pronto quando:** um CSV/XLSX/Parquet/JSON real é enviado, processado no
em segundo plano e explorado na interface com números conferidos contra pandas nos testes.

## Fase 3 — Agent Foundation

| # | Item | Detalhes |
|---|---|---|
| 3.1 | Modelos de análise | Migrations: analyses, agent_tasks, agent_executions, analysis_results, analysis_events, approvals. |
| 3.2 | Contratos | `ExecutionPlan`, `PlannedTask`, `TaskInput`, `ResultRef`, `AgentOutput`, `Finding`. |
| 3.3 | Registro de ferramentas | `ToolSpec` (nome, agente, schema, `heavy`, aprovação), registro imutável, `ToolContext`. |
| 3.4 | Execução isolada | Process pool com rlimits e timeout. |
| 3.5 | Ferramentas Data Engineer | inspect, profile, missing, duplicates, type inconsistencies, clean, transform, quality report (com novas versões). |
| 3.6 | Ferramentas Data Analyst | descriptive, correlation, distribution, categorical, numerical, groupby, trend, EDA report. |
| 3.7 | Camada LLM | `ModelResolver`, fábrica de `LlmAgent`, callbacks de autorização/telemetria, contagem de tokens e custo. |
| 3.8 | Agentes | Data Engineer e Data Analyst com prompts versionados. |
| 3.9 | Planejamento | Orchestrator com `output_schema`, `PlanValidator`, templates determinísticos (ADR-0006). |
| 3.10 | ExecutionEngine | DAG, paralelismo, timeout, retry, cancelamento, resultados parciais, eventos. |
| 3.11 | API de análises | Criar (idempotente), listar, detalhar, cancelar, aprovar, resultados, tarefas. |
| 3.12 | Testes | Ferramentas com fixtures; engine com `FakeLlm` (planos inválidos, JSON malformado, timeouts, cancelamento). |

**Pronto quando:** uma análise exploratória é criada via API, planejada,
executada por Data Engineer + Data Analyst com cálculos reais, e seus
resultados ficam persistidos e consultáveis.

## Fase 4 — Data Science Specialists

| # | Item |
|---|---|
| 4.1 | Ferramentas estatísticas com verificação de pressupostos (normalidade, homocedasticidade, tamanho amostral) e efeito. |
| 4.2 | Statistician Agent. |
| 4.3 | Anomalias: Z-score, IQR, Isolation Forest, LOF, DBSCAN, séries temporais, severidade e explicação. |
| 4.4 | Anomaly Detection Agent. |
| 4.5 | ML engine: detecção de problema, pipelines sklearn, splits estratificado/temporal/por grupo, baseline, CV. |
| 4.6 | Algoritmos de regressão, classificação (incl. XGBoost) e clusterização; métricas. |
| 4.7 | Comparação de modelos com critérios além da métrica; registro com artefato joblib. |
| 4.8 | ML Engineer Agent (aprovação para treinos caros quando configurado). |
| 4.9 | Ferramentas de visualização (8 tipos) com remoção de estilo e amostragem. |
| 4.10 | Visualization Agent. |
| 4.11 | Report Agent com seções determinísticas e verificação de fundamentação numérica. |
| 4.12 | Testes por ferramenta e fluxo multiagente completo. |

## Fase 5 — Execution Experience

| # | Item |
|---|---|
| 5.1 | SSE com replay por `Last-Event-ID`, pub/sub Redis, fallback por polling, heartbeat. |
| 5.2 | Cliente SSE no frontend com reconexão. |
| 5.3 | Conversas e mensagens (API + persistência), chat inicia análises. |
| 5.4 | AI Analysis Workspace: chat, painel de contexto, painel de execução. |
| 5.5 | AnalysisPlan (grafo de dependências) e AgentExecutionTimeline. |
| 5.6 | Aprovação de tarefas na interface. |
| 5.7 | Página de resultados com as 9 abas. |
| 5.8 | ChartContainer com Plotly lazy e tema. |
| 5.9 | Agent Monitoring com métricas reais e fluxo. |
| 5.10 | Histórico e comparação de análises. |

## Fase 6 — Reports e Models

| # | Item |
|---|---|
| 6.1 | Exportação PDF (WeasyPrint) e CSV; download autenticado. |
| 6.2 | Página Reports e ReportViewer. |
| 6.3 | Registro e versionamento de modelos, página Models. |
| 6.4 | Previsões com validação de `input_schema` (formulário e lote CSV). |
| 6.5 | Comparação de modelos na interface. |

## Fase 7 — Quality e Security

| # | Item |
|---|---|
| 7.1 | Revisão de segurança: uploads maliciosos, injeção, XSS, CSRF, acesso cruzado, prompt injection. |
| 7.2 | Rate limiting completo e limites configuráveis revisados. |
| 7.3 | E2E dos 8 fluxos da especificação + axe. |
| 7.4 | OpenTelemetry opcional, métricas de custo e tokens. |
| 7.5 | Avaliação de agentes com conjunto versionado. |
| 7.6 | Desempenho com datasets grandes (leitura colunar, amostragem, memória). |
| 7.7 | Job de retenção. |

## Fase 8 — Docker de produção

| # | Item |
|---|---|
| 8.1 | Imagens mínimas, usuário não-root, `read_only` onde possível. |
| 8.2 | `docker-compose.prod.yml` com limites de CPU/memória e reinício. |
| 8.3 | Documentação de operação: variáveis, backup/restore, atualização. |
| 8.4 | Teste de fumaça da stack de produção no CI. |

## Novo visual — o campo de dados vivo (ADR-0023)

| # | Item |
|---|---|
| V.1 | Paleta viridis, fontes, forma do "D" e motor do campo. |
| V.2 | Menu embaixo, cabeçalho e abertura com o logo. |
| V.3 | Telas de entrada. |
| V.4 | Visão geral e dataset desenhados com as linhas reais. |
| V.5 | Análise ao vivo, resultado e agentes. |
| V.6 | Projetos, modelos, relatórios, configurações e espaço de trabalho. |
| V.7 | Documentos, guia de aprendizado e revisão em três tamanhos. |

## Demonstração pública grátis (ADR-0024)

| # | Item |
|---|---|
| D.1 | Endereço do banco como o Neon entrega e cópia dos arquivos no PostgreSQL. |
| D.2 | Código de convite no cadastro e segredo entre a Vercel e a API. |
| D.3 | Telas: convite, aviso de demonstração e servidor acordando. |
| D.4 | `render.yaml`, `vercel.json`, comando de partida e guia passo a passo. |
| D.5 | Simulação de 512 MB com a configuração real, PDF e duas pessoas. |
| D.6 | Publicar e conferir no ar (feito pelo dono do projeto, com o guia). |
