# DataMind AI

Plataforma de ciência e análise de dados com arquitetura multiagentes. O
usuário envia um dataset, faz perguntas em linguagem natural e uma equipe de
agentes especializados (Data Engineer, Data Analyst, Statistician, ML Engineer,
Anomaly Detection, Visualization e Report), coordenada por um Orchestrator,
executa cálculos reais em Python e entrega resultados verificáveis, gráficos e
relatórios.

> **Status:** Fase 0 (arquitetura) concluída e aguardando aprovação. Ainda não
> há código executável.

## Stack

- **Frontend:** Next.js · React · TypeScript · Tailwind CSS · shadcn/ui · TanStack Query · Plotly/Recharts
- **Backend:** Python 3.12 · FastAPI · Pydantic · SQLAlchemy 2 · Alembic
- **Agentes:** Google Agent Development Kit (Gemini como provedor inicial, provedores configuráveis)
- **Dados e ML:** pandas · NumPy · SciPy · statsmodels · scikit-learn · XGBoost · PyArrow
- **Infra:** PostgreSQL · Redis · Docker Compose

## Documentação

Toda a arquitetura, decisões e o plano de implementação estão em
[`docs/`](docs/README.md).

## Desenvolvimento

Fluxo Git e convenções em [`docs/development`](docs/development/CONTRIBUTING.md).
As instruções de execução local e com Docker serão adicionadas na Fase 1.
