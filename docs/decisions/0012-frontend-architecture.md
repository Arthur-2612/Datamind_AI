# ADR-0012 — Arquitetura do frontend

- **Status:** Aceita (o layout com menu lateral foi substituído pela [ADR-0023](0023-living-field-visual.md))
- **Data:** 2026-12-19

## Contexto
Stack obrigatória: Next.js, React, TypeScript, Tailwind, shadcn/ui, TanStack
Query, React Hook Form, Zod, Recharts/Plotly, Lucide. A interface deve parecer
um produto profissional, não um template de IA.

## Decisão
- **Next.js 16 App Router**, `output: "standalone"` para a imagem Docker.
- Rotas: grupo `(auth)` (login, cadastro, recuperação) e grupo `(app)` com
  layout persistente (sidebar recolhível + header).
- **Dados do servidor somente via TanStack Query** chamando a API pela mesma
  origem (`/api/v1/*` reescrito para o backend). Sem lógica de negócio no Next.
- Cliente HTTP tipado: os tipos TypeScript são **gerados do OpenAPI** do
  backend (`openapi-typescript`), evitando divergência de contrato.
- **Design tokens** como variáveis CSS (cores, tipografia, espaçamentos, raios,
  sombras, estados) consumidas pelo tema do Tailwind 4; tema escuro padrão e
  tema claro equivalentes. Componentes shadcn/ui copiados e **adaptados** aos
  tokens.
- Organização por *feature* (`src/features/datasets`, `.../analyses`...), com
  componentes compartilhados em `src/components`.
- Formulários com React Hook Form + Zod; os schemas Zod espelham as regras do
  backend, mas a validação do backend é a autoridade.
- Testes: Vitest + React Testing Library (componentes), Playwright (E2E).

## Consequências
- Mudanças de contrato quebram o build do frontend em vez de falhar em produção.
- O design system é construído antes das telas (Fase 1), conforme a especificação.
