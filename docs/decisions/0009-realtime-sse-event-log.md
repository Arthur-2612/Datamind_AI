# ADR-0009 — Tempo real: SSE com log de eventos persistido

- **Status:** Aceita
- **Data:** 2026-12-19

## Contexto
O usuário precisa acompanhar agentes em tempo real, com reconexão sem perder
eventos e consulta posterior. A interface não pode mostrar animações falsas.

## Decisão
- Toda mudança relevante (análise, tarefa, agente, resultado parcial,
  aprovação) gera um evento gravado em **`analysis_events`** com `sequence`
  crescente por análise, **na mesma transação** que muda o estado.
- Após o commit, o evento é publicado no canal Redis `analysis:{id}`.
- `GET /api/v1/analyses/{id}/events` é um stream **SSE**: ao conectar, envia os
  eventos com `sequence > Last-Event-ID` lidos do banco e depois repassa os
  novos do Redis. O `id` SSE é o `sequence`, então o navegador reconecta do
  ponto exato.
- *Heartbeat* a cada 15 s para manter proxies abertos.
- Se o Redis cair, o stream continua por *polling* do banco a cada 2 s
  (degradação, não falha).

## Alternativas consideradas
- **WebSocket:** bidirecional sem necessidade; SSE é mais simples e reconecta
  nativamente.
- **Somente Redis Streams:** Redis não pode ser fonte de verdade.

## Consequências
- A timeline do frontend é reconstruída a partir dos mesmos eventos, ao vivo
  ou depois.
- O volume de eventos por análise é limitado (sem eventos de token a token).
