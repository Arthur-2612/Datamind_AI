# ADR-0004 — Execução assíncrona: fila de jobs no PostgreSQL e worker dedicado

- **Status:** Aceita; para a ingestão de datasets, substituída pela [ADR-0014](0014-simple-background-ingest.md)
- **Data:** 2026-12-19

## Contexto
Análises multiagentes duram de segundos a minutos e incluem trabalho pesado de
CPU (treino de modelos). Não podem rodar dentro da requisição HTTP. Precisamos
de: durabilidade (não perder uma análise se o worker reiniciar), cancelamento,
timeout, retry com limite e rastreabilidade.

## Decisão
- Uma tabela **`jobs`** no PostgreSQL funciona como fila. O worker reivindica
  trabalho com `SELECT ... FOR UPDATE SKIP LOCKED`, grava `locked_by`,
  `locked_at` e um *heartbeat*.
- Jobs com heartbeat vencido voltam para a fila (recuperação após crash) até
  `max_attempts`; depois disso a análise é marcada `failed` com motivo explícito.
- O cancelamento é um pedido persistido (`cancel_requested_at`). O worker o
  observa entre tarefas e propaga um `asyncio.Event` para o runner do ADK
  (`abort_signal`).
- **Redis** é usado apenas para o que é efêmero: *pub/sub* de eventos para SSE
  ao vivo, cache de perfis e rate limiting. **Redis nunca é fonte de verdade.**
- O processo `worker` roda o mesmo código do backend com outro entrypoint
  (`python -m app.workers.main`). A concorrência é configurável
  (`WORKER_CONCURRENCY`).

## Alternativas consideradas
- **Celery:** maduro, mas síncrono por natureza (o ADK é async), traz um broker
  e um backend de resultados que duplicam o estado já persistido no PostgreSQL.
- **arq / RQ / Dramatiq com Redis:** o estado do job ficaria no Redis,
  contrariando a regra de não usar Redis como armazenamento permanente.
- **BackgroundTasks do FastAPI:** morre junto com o processo da API e não
  sobrevive a reinícios.

## Consequências
- Uma dependência a menos (sem broker); transações atômicas entre "criar
  análise" e "enfileirar job".
- Throughput limitado pelo PostgreSQL — mais que suficiente para dezenas de
  análises simultâneas. Se um dia não for, a interface `JobQueue` permite trocar
  a implementação.
