# API — visão geral dos contratos

Base: `/api/v1`. A documentação completa é gerada pelo FastAPI em `/api/docs`
(OpenAPI), e os tipos do frontend são gerados a partir dela.

## 1. Convenções

| Tema | Regra |
|---|---|
| Autenticação | Cookies `httpOnly` (ADR-0008). Métodos mutáveis exigem `X-CSRF-Token`. |
| Recursos de outro usuário | `404 Not Found` (não revela existência). |
| Criação | `201 Created` com o recurso; trabalho assíncrono responde `202 Accepted`. |
| Validação | `422` com `details.fields[]` (campo, mensagem, código). |
| Conflitos | `409` (ex.: e-mail já cadastrado, análise já finalizada ao cancelar). |
| Rate limit | `429 rate_limited` com o cabeçalho `Retry-After` e `details.retry_after_seconds`. Limites por pessoa em upload, criação de análise, mensagem de conversa, previsão e download de relatório, mais um limite geral por minuto em toda a API (valores em `docs/development/limits.md`). |
| Paginação | `?limit=` (máx. 100) e `?cursor=`; resposta `{ "items": [...], "next_cursor": "..." | null }`. |
| Ordenação/filtros | `?sort=-created_at`, `?status=running`, `?q=` quando aplicável. |
| Idempotência | `Idempotency-Key` em `POST /analyses`. As previsões não são gravadas e repetir dá o mesmo resultado, então não precisam da chave (ADR-0018). |
| Correlação | `X-Request-ID` aceito e sempre devolvido. |

### Formato de erro

```json
{
  "error": {
    "code": "dataset_not_ready",
    "message": "The dataset is still being processed.",
    "details": { "status": "processing" },
    "request_id": "01JF..."
  }
}
```

## 2. Endpoints

### Sistema
| Método | Rota | Descrição |
|---|---|---|
| GET | `/health/live` · `/health/ready` | Health checks (fora de `/api/v1`). |
| GET | `/system/capabilities` | LLM configurado?, formatos e limites de upload. |

### Autenticação
| Método | Rota | Resposta |
|---|---|---|
| POST | `/auth/register` | 201 usuário + cookies |
| POST | `/auth/login` | 200 usuário + cookies |
| POST | `/auth/refresh` | 204, rotaciona cookies |
| POST | `/auth/logout` | 204, revoga a sessão |
| GET | `/auth/me` | 200 usuário |
| POST | `/auth/password/forgot` · `/auth/password/reset` | 202 · 204 |
| GET · DELETE | `/auth/sessions` · `/auth/sessions/{id}` | Lista e revoga sessões |
| PATCH | `/users/me` · `/users/me/password` | Perfil e troca de senha |

### Projetos, datasets, análises, agentes, modelos, relatórios e conversas
Exatamente os endpoints listados na seção 8 da especificação, mais:

| Método | Rota | Descrição |
|---|---|---|
| GET | `/overview` | Contadores e atividade recente do usuário (Overview). |
| GET | `/datasets/{id}/versions` | Linhagem de versões. |
| GET | `/datasets/{id}/preview?version=&offset=&limit=` | Linhas paginadas (máx. 500). |
| GET | `/analyses/{id}/tasks` | Plano e status das tarefas. |
| GET | `/analyses/{id}/visualizations` | Figuras da análise. |
| POST | `/analyses/{id}/approve` | Body `{ approval_id, decision: "approved" \| "rejected" }`. |
| GET | `/reports?project_id=&limit=&offset=` | Relatórios do usuário: as análises concluídas com relatório. O id do relatório é o id da análise (ADR-0018). |
| GET | `/reports/{id}/download?format=pdf` | O relatório em PDF, gerado na hora. |
| GET | `/reports/{id}/download?format=csv&task=&table=` | Uma tabela de resultado em CSV (fórmulas neutralizadas). |
| GET | `/models?project_id=&limit=&offset=` | Modelos registrados, dos mais novos aos mais antigos. |
| GET · DELETE | `/models/{id}` | Detalhe com métricas e `input_schema`; exclusão lógica que apaga o arquivo. |
| POST | `/models/{id}/predict` | Body `{ values: { coluna: valor } }`; previsão, probabilidades (classificação) e avisos. `422` com `details.problems[]`; `409 model_unavailable` se o arquivo não confere com o hash. |
| POST | `/models/{id}/predict/batch` | Upload `multipart` de um CSV (até `PREDICT_MAX_BYTES` e `PREDICT_MAX_ROWS`); devolve `{ rows, warnings, file_name, csv }`. |

### Uso do LLM em `GET /analyses/{id}`

Desde a Fase 7 (ADR-0019), a análise traz o que o LLM gastou:

| Campo | Conteúdo |
|---|---|
| `llm_usage` | `{ calls, input_tokens, output_tokens, estimated_cost_usd }` somando todas as chamadas, ou `null` se não houve nenhuma. Tokens ficam `null` se algum provedor não informou; o custo fica `null` sem preço em `LLM_PRICES`. |
| `tasks[].llm_usage` | O mesmo, só das chamadas daquele passo (a explicação). |
| `llm_budget_tokens` | O orçamento `LLM_MAX_TOKENS_PER_ANALYSIS`, ou `null` quando não há LLM configurado. |

## 3. Eventos SSE — `GET /analyses/{id}/events`

```
id: 42
event: agent.completed
data: {"event_id":"…","analysis_id":"…","event_type":"agent.completed",
       "timestamp":"2026-12-19T14:03:11.204Z","agent_id":"data_analyst",
       "task_id":"…","payload":{"duration_ms":5321,"result_ids":["…"]}}
```

| Evento | Payload |
|---|---|
| `analysis.started` | `{analysis_type}` |
| `analysis.planning` | `{}` → depois `{plan}` |
| `agent.started` | `{task_key, attempt}` |
| `agent.progress` | `{task_key, step, tool?}` |
| `agent.completed` | `{task_key, duration_ms, result_ids}` |
| `agent.failed` | `{task_key, error_code, message, will_retry}` |
| `task.waiting_approval` | `{approval_id, requested_action, description}` |
| `analysis.partial_result` | `{result_id, result_type, title}` |
| `analysis.completed` | `{report_id, warnings[]}` |
| `analysis.failed` | `{error_code, message}` |
| `analysis.cancelled` | `{by}` |

Reconexão: o navegador reenvia `Last-Event-ID`; o servidor reenvia os eventos
com `sequence` maior. Quando a análise está em estado final, o servidor envia
o histórico e encerra o stream.
