# ADR-0001 — Monólito modular em um monorepositório

- **Status:** Aceita
- **Data:** 2026-12-19

## Contexto
O DataMind AI tem frontend, API, orquestração de agentes, ferramentas de ciência
de dados e um worker de processamento. A especificação proíbe microserviços
prematuros, mas exige que workers e agentes possam ser separados no futuro.

## Decisão
- Um **monorepositório** com `frontend/`, `backend/`, `infrastructure/` e `docs/`.
- O backend é um **monólito modular** em Python: um único pacote `app` com
  módulos de domínio (`auth`, `projects`, `datasets`, `analyses`, `agents`,
  `models`, `reports`, `conversations`) e camadas internas
  (`api` → `services` → `repositories`; `agents` → `tools`).
- O mesmo código roda em **dois processos**: `api` (FastAPI/Uvicorn) e `worker`
  (execução de análises). A separação acontece por *entrypoint*, não por
  repositório nem por serviço de rede.

Regras de dependência entre camadas (verificadas em revisão e, depois, por
teste de importação):

```
api ──► services ──► repositories ──► models (ORM)
              │
              └──► agents ──► tools ──► data engine (pandas, sklearn...)
```

- `tools` nunca importa `api` nem acessa a sessão HTTP.
- `agents` nunca acessa o banco diretamente; usa `services`.
- `api` nunca contém regra de negócio.

## Alternativas consideradas
- **Microserviços (API, agentes, ML separados):** custo operacional alto,
  transações distribuídas e contratos de rede sem benefício na escala atual.
- **Repositórios separados para frontend e backend:** dificulta mudanças
  coordenadas de contrato de API e o histórico único pedido para o projeto.

## Consequências
- Deploy simples: um `docker compose up`.
- O worker pode virar um serviço independente apenas trocando o entrypoint.
- Exige disciplina nas fronteiras de módulos; violações viram dívida rapidamente.
