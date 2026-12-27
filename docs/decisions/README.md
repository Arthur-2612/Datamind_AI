# Architecture Decision Records

| ADR                                            | Título                                                                              | Status                                |
| ---------------------------------------------- | ----------------------------------------------------------------------------------- | ------------------------------------- |
| [0001](0001-modular-monolith-monorepo.md)      | Monólito modular em um monorepositório                                              | Aceita                                |
| [0002](0002-docker-only-deployment.md)         | Implantação somente com Docker; GCP fora do escopo                                  | Aceita                                |
| [0003](0003-python-toolchain.md)               | Toolchain Python: 3.12, uv, Ruff, MyPy, Pytest                                      | Aceita                                |
| [0004](0004-background-jobs-postgres-queue.md) | Fila de jobs no PostgreSQL e worker dedicado                                        | Aceita                                |
| [0005](0005-agent-runtime-adk-dag-executor.md) | Google ADK + executor de DAG próprio                                                | Aceita                                |
| [0006](0006-deterministic-planner-fallback.md) | Planejador determinístico e modo sem LLM                                            | Aceita                                |
| [0007](0007-dataset-storage-and-versioning.md) | Armazenamento e versionamento em Parquet                                            | Aceita                                |
| [0008](0008-authentication-sessions.md)        | JWT em cookies httpOnly com refresh rotativo                                        | Aceita                                |
| [0009](0009-realtime-sse-event-log.md)         | SSE com log de eventos persistido                                                   | Aceita                                |
| [0010](0010-visualization-spec.md)             | Visualizações em especificação Plotly                                               | Aceita                                |
| [0011](0011-tool-execution-isolation.md)       | Isolamento da execução computacional                                                | Aceita                                |
| [0012](0012-frontend-architecture.md)          | Arquitetura do frontend                                                             | Aceita                                |
| [0013](0013-reports-and-grounding.md)          | Relatórios fundamentados e exportação                                               | Aceita                                |
| [0014](0014-simple-background-ingest.md)       | Processamento de datasets com tarefas em segundo plano do FastAPI                   | Aceita (substitui a 0004 na ingestão) |
| [0015](0015-simple-analysis-engine.md)         | Motor de análises simplificado para a Fase 3                                        | Aceita                                |
| [0016](0016-phase-4-specialists.md)            | Especialistas da Fase 4 com o motor simples                                         | Aceita                                |
| [0017](0017-phase-5-execution-experience.md)   | Experiência de execução da Fase 5: eventos, conversas e workspace                   | Aceita                                |
| [0018](0018-phase-6-reports-and-models.md)     | Relatórios e modelos da Fase 6: PDF/CSV, registro de modelos e previsões            | Aceita                                |
| [0019](0019-phase-7-quality-and-security.md)   | Qualidade e segurança da Fase 7: retenção, rate limiting, tokens e custo, avaliação | Aceita                                |
| [0020](0020-data-cleaning-and-versions.md)     | Limpeza de dados com novas versões do dataset                                       | Aceita                                |
| [0021](0021-production-docker.md)              | Docker de produção: endurecimento, limites, HTTPS com Caddy, backup e restauração   | Aceita                                |
| [0022](0022-portuguese-and-english.md)         | Site em português e em inglês, e redesenho das telas                                | Aceita                                |
| [0023](0023-living-field-visual.md)            | Novo visual: campo de dados vivo, paleta viridis e menu embaixo                     | Aceita                              |
| [0024](0024-free-public-demo.md)              | Demonstração pública grátis: Vercel, Render e Neon                                  | Proposta                              |

Novas decisões usam [0000-template.md](0000-template.md). Uma ADR aceita não é
editada para mudar a decisão: cria-se outra que a substitui.
