# Histórico de desenvolvimento

Registro das entregas **efetivamente concluídas**, atualizado ao fim de cada
fase. Nada é registrado aqui antes de ser verificado.

## Fase 0 — Discovery e arquitetura

- **Branch:** `docs/phase-0-architecture` → `develop`
- **Status:** concluída e aprovada pelo dono do projeto.

### Entregas
- Análise do repositório e do ambiente, com versões atuais das dependências e
  verificação prática da API do Google ADK 2.17.
- Proposta de arquitetura com diagramas de componentes, camadas e sequência.
- Arquitetura multiagentes: grafo, comunicação, contratos, catálogo de
  ferramentas, estados, falhas, segurança e avaliação.
- Modelo de dados com ERD, constraints, índices, isolamento e retenção.
- Visão geral da API e catálogo de eventos SSE.
- Arquitetura de frontend e design tokens com contraste WCAG medido.
- Estrutura de diretórios.
- 13 ADRs, todas aceitas (ADR-0006 aprovada após a revisão).
- Backlog por fases com branches, critérios de aceitação e registro de riscos.
- Documentação de workflow Git, commits e contribuição; `CLAUDE.md`.

### Verificação
- Documentação revisada; diagramas Mermaid conferidos quanto à sintaxe.
- Sem código de aplicação nesta fase, portanto sem testes automatizados.

## Fase 1 — Foundation

- **Branches:** `feature/backend-foundation`, `feature/database-foundation`,
  `feature/authentication`, `feature/frontend-foundation`,
  `feature/design-system`, `feature/auth-ui`, `feature/docker-compose`,
  `ci/github-actions`, `fix/ci-stack-startup`, `docs/phase-1-closeout` → `develop`
- **Status:** concluída, aguardando aprovação do dono do projeto.

### Entregas
- **Backend:** FastAPI com fábrica de app, configuração validada (segredos
  obrigatórios em produção), logs JSON com `X-Request-ID` e contexto de
  correlação, envelope de erros padronizado, cabeçalhos de segurança e
  `/health/live` + `/health/ready`.
- **Banco:** SQLAlchemy 2 async, UUIDv7, convenções de nomes e migration
  inicial (`users`, `user_sessions`, `password_reset_tokens`, `audit_logs`).
- **Autenticação (ADR-0008):** Argon2id, JWT de acesso ligado à sessão,
  refresh opaco com rotação e detecção de reuso, cookies httpOnly, CSRF
  double submit, rate limiting por IP no Redis, recuperação de senha por
  e-mail, troca de senha, listagem e revogação de sessões, auditoria.
- **Capabilities:** a API informa política de senha, se há serviço de e-mail
  e se há LLM configurado; a interface se adapta sem simular nada.
- **Frontend:** Next.js 16 standalone, design tokens escuro/claro com teste
  de contraste WCAG AA, componentes base no padrão shadcn sobre Radix,
  estados (vazio, erro, carregamento, confirmação), shell com sidebar
  recolhível e tema persistido, cliente de API tipado a partir do OpenAPI
  com CSRF e refresh automático.
- **Telas:** login, cadastro, recuperação e redefinição de senha, visão
  geral (configuração real do workspace) e configurações (perfil, senha,
  sessões). Rotas protegidas por `proxy.ts` e por um gate de sessão.
- **Docker:** imagens multi-stage sem root para API e frontend; Compose com
  PostgreSQL, Redis efêmero, job de migration, API e frontend, com health
  checks e ordem de inicialização. Só o frontend é publicado.
- **CI:** Ruff, MyPy, drift de migrations, Pytest (PostgreSQL e Redis reais),
  ESLint, Prettier, tsc, Vitest, build do Next, verificação dos tipos gerados
  da API, Playwright na stack real e smoke test do Docker Compose.

### Verificação
- Backend: `ruff check` e `ruff format --check` limpos; `mypy app` (strict)
  sem erros; `pytest` com 70 testes passando.
- Migrations: `upgrade → downgrade → upgrade` e `alembic check` sem diferenças.
- Frontend: `lint`, `format:check` e `typecheck` limpos; Vitest com 102
  testes passando; `pnpm build` gerando 10 rotas.
- E2E: 9 testes Playwright passando contra API + PostgreSQL + Redis + servidor
  standalone, incluindo verificações axe WCAG A/AA, também a partir de um
  clone limpo.
- Backend em modo produção com as dependências da imagem: cookies `Secure`,
  HSTS, recuperação desativada sem SMTP e IP encaminhado registrado na
  auditoria.
- GitHub Actions em `develop`: todos os 5 jobs verdes, incluindo a subida do
  Docker Compose com smoke test pelo frontend.

### Desvios do plano
- O serviço `worker` não entrou no Compose: ainda não há fila de jobs, e um
  processo sem trabalho seria artificial. Entra na Fase 3 junto com a fila
  em PostgreSQL (ADR-0004).
- TypeScript 5.9 em vez de 7.1: `typescript-eslint` aceita apenas `<6.1`.
- Componentes no padrão shadcn escritos à mão: o registro do shadcn não era
  acessível no ambiente de build.

### Problemas encontrados e corrigidos
- O cliente de API não renovava a sessão em `/auth/me` e `/auth/sessions`
  (tratava todo `/auth/*` como endpoint de credencial).
- `capabilities` lia as variáveis de ambiente em vez das configurações da
  aplicação.
- A pasta vazia `frontend/public` não era versionada e quebrava o build
  Docker e o servidor standalone num clone limpo (detectado pelo CI).
