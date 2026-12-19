# 01 — Análise do repositório e do ambiente

> Fase 0 · Discovery. Data da análise: 2026-12-19.

## 1. Estado atual do repositório

| Item | Situação |
|---|---|
| Branch padrão | `main` |
| Commits existentes | `Initial commit` (README) e merge das skills do Claude Code |
| Código de aplicação | Nenhum. Não há frontend, backend, Docker nem testes. |
| Documentação | `README.md` com uma frase de descrição do produto |
| Ferramentas de IA | `.claude/skills/` com 8 skills de desenvolvimento (python-expert, data-science, machine-learning, frontend-design, backend-architecture, database-design, software-testing, google-adk) |
| CI/CD | Inexistente |

**Conclusão:** o projeto é *greenfield*. Não existe código a preservar além do
README e das skills. Toda a estrutura será criada a partir das decisões desta
fase, sem risco de sobrescrever funcionalidade existente.

## 2. Ferramentas disponíveis no ambiente de desenvolvimento

| Ferramenta | Versão encontrada | Observação |
|---|---|---|
| Python | 3.13 | A imagem Docker usará **Python 3.12** (versão-alvo da especificação; todas as libs suportam). |
| uv | 0.11 | Gerenciador de dependências e ambientes Python escolhido (ADR-0003). |
| Node.js | 22 LTS | Compatível com Next.js 16. |
| pnpm | 10 | Gerenciador de pacotes do frontend. |
| PostgreSQL | 16 (cliente e servidor) | Permite rodar testes de integração reais sem Docker. |
| Redis | 7.0 | Idem. |
| Docker CLI | 29 | Disponível, mas **sem daemon** no ambiente de desenvolvimento na nuvem. O build das imagens será validado no CI (GitHub Actions) e na máquina do usuário. |

## 3. Versões estáveis das dependências principais (pesquisadas em 2026-12)

### Backend
| Pacote | Versão | Uso |
|---|---|---|
| fastapi | 0.168 | API HTTP |
| pydantic | 2.14 | Contratos e validação |
| sqlalchemy | 2.1 | ORM (async) |
| alembic | 1.20 | Migrations |
| asyncpg | 0.32 | Driver PostgreSQL async |
| redis (redis-py) | 8.2 | Pub/sub de eventos, cache, rate limit |
| google-adk | 2.17 | Runtime de agentes |
| pandas / numpy / pyarrow | 3.1 / — / 26 | Processamento de dados |
| scipy / statsmodels | 1.18 / 0.15 | Estatística |
| scikit-learn / xgboost | 1.10 / 3.4 | Machine Learning |
| plotly | 7.2 | Especificação de gráficos |
| argon2-cffi / pyjwt | 25.1 / 2.15 | Hash de senha e JWT |
| sse-starlette | 4.0 | Server-Sent Events |
| weasyprint | 70 | Exportação de relatórios em PDF |
| pytest / ruff / mypy | 9.2 / 0.17 / 2.5 | Qualidade |

### Frontend
| Pacote | Versão |
|---|---|
| next | 16.5 |
| react | 19.3 |
| typescript | 5.9 (7.1 disponível; `typescript-eslint` aceita apenas `<6.1`) |
| tailwindcss | 4.3 |
| @tanstack/react-query | 5.108 |
| react-hook-form / zod | 7.94 / 4.6 |
| recharts | 3.11 |
| plotly.js-cartesian-dist-min | 4.3 |
| lucide-react | 1.94 |
| vitest / @playwright/test | 5.1 / 1.66 |

As versões exatas serão fixadas em lockfiles (`uv.lock`, `pnpm-lock.yaml`) na Fase 1.

## 4. Verificação da API do Google ADK 2.17

A skill `google-adk` exige verificar a versão instalada antes de projetar. Foi
instalado o `google-adk==2.17.1` em ambiente temporário e inspecionado:

- `LlmAgent` aceita `output_schema` (Pydantic) → contratos estruturados nas
  fronteiras dos agentes.
- `LlmAgent` aceita `timeout` e `retry_config` → limites por agente.
- Callbacks `before_tool_callback`, `after_tool_callback` e
  `on_tool_error_callback` → ponto único para autorização, auditoria e
  telemetria de ferramentas.
- `Runner.run_async(..., abort_signal=asyncio.Event)` → cancelamento
  cooperativo de uma execução.
- Eventos do runner trazem `usage_metadata` → contabilização de tokens e custo.
- Registro de modelos por padrão de nome: `gemini-*` (Gemini nativo),
  `claude-*` (Anthropic nativo) e `LiteLlm` para outros provedores →
  a abstração de provedores exigida pela especificação já existe no ADK e
  será encapsulada por uma camada fina nossa (ADR-0005).

## 5. Problemas e lacunas identificados

1. **Sem daemon Docker no ambiente de desenvolvimento remoto.** Mitigação:
   testes de integração usam PostgreSQL e Redis locais; o build das imagens é
   verificado no CI.
2. **Sem credencial de LLM.** Nenhuma `GEMINI_API_KEY` está configurada.
   Mitigação: integração configurável por variável de ambiente, planejador
   determinístico como modo degradado honesto (ADR-0006) e testes que usam
   um modelo falso apenas dentro da suíte de testes.
3. **A especificação pede Google Cloud**, mas o dono do projeto decidiu que o
   deploy final será apenas Docker. GCS, Cloud Run, Cloud SQL e Secret Manager
   ficam fora do escopo (ADR-0002). A interface de storage permanece abstrata
   para que um backend de nuvem possa ser adicionado sem refatoração.
4. **Entidades ausentes na especificação** necessárias para requisitos que ela
   mesma impõe: eventos persistidos para SSE com reconexão, sessões/refresh
   tokens para "gerenciamento de sessões" e uma fila de jobs persistente.
   Detalhado em `docs/database/data-model.md`.
