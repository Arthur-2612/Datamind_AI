# ADR-0006 — Planejador determinístico e funcionamento sem chave de LLM

- **Status:** Aceita (aprovada pelo dono do projeto em 2026-12-19)
- **Data:** 2026-12-19

## Contexto
Sem `GEMINI_API_KEY` (ou outra chave), o Orchestrator não consegue interpretar
linguagem natural. A especificação proíbe simular integrações e inventar
resultados, mas também diz para não usar agentes quando uma função
determinística resolve melhor.

## Decisão
- Existem **tipos de análise pré-definidos**: `data_quality`, `exploratory`,
  `statistical`, `anomaly_detection`, `machine_learning`, `full`.
- Para cada tipo há um **template de plano determinístico** (Python puro) que
  gera o mesmo `ExecutionPlan` validado pelo executor.
- Com LLM configurado: o Orchestrator planeja a partir do texto livre e pode
  usar o template como ponto de partida.
- **Sem LLM configurado:** a interface permite escolher o tipo de análise e as
  colunas-alvo; o template gera o plano e as ferramentas executam os cálculos
  reais normalmente. Os textos interpretativos dos agentes **não são gerados**
  e a interface informa isso claramente ("interpretação por IA indisponível:
  nenhum provedor de LLM configurado"). Nenhum texto é fabricado.
- O endpoint `GET /api/v1/system/capabilities` informa ao frontend se há LLM.

## Alternativas consideradas
- **Exigir chave para qualquer análise:** o produto ficaria inutilizável em
  desenvolvimento e nos testes E2E.
- **Respostas "mock" de LLM fora dos testes:** proibido pela especificação.

## Consequências
- Os testes E2E rodam ponta a ponta sem chave real.
- Toda a matemática fica testável sem LLM.
- O modelo falso de LLM existe **somente** em `backend/tests/`.
