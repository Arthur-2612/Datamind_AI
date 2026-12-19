# ADR-0002 — Implantação somente com Docker; Google Cloud fora do escopo

- **Status:** Aceita
- **Data:** 2026-12-19

## Contexto
A especificação original prevê Cloud Run, Cloud SQL, Cloud Storage, Memorystore,
Secret Manager e Cloud Logging. O dono do projeto decidiu que a aplicação final
será entregue **apenas em Docker**, ignorando a parte de Google Cloud.

## Decisão
- O alvo de implantação é **Docker Compose**: `frontend`, `api`, `worker`,
  `postgres`, `redis` e um job `migrate` que roda as migrations antes da API.
- Haverá dois arquivos: `docker-compose.yml` (desenvolvimento, com hot reload)
  e `docker-compose.prod.yml` (imagens otimizadas, usuários não-root, health checks).
- **Storage de objetos:** volume Docker dedicado (`/data/storage`), acessado
  por uma interface `ObjectStorage` com uma implementação `LocalFileStorage`.
  Nenhuma implementação de nuvem será escrita.
- **Segredos:** variáveis de ambiente via arquivo `.env` (não versionado), com
  `.env.example` documentado.
- **Logs:** JSON estruturado em stdout, coletável por qualquer driver Docker.
- **Gemini continua sendo o LLM inicial**: é uma API externa, não infraestrutura
  GCP, e só exige uma chave.

## Alternativas consideradas
- Manter o código de GCS/Cloud Run "pronto para usar": seria código sem uso nem
  teste, contrariando a regra de não criar funcionalidades falsas.

## Consequências
- A Fase 8 do roadmap passa a ser **Docker de produção** em vez de deploy GCP.
- A interface de storage mantém a porta aberta para S3/GCS no futuro sem
  refatorar serviços.
- Backup do volume e do PostgreSQL fica documentado como responsabilidade do
  operador (`docs/operations`, Fase 8).
