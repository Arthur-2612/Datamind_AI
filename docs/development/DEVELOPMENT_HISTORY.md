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
- **Status:** concluída e aprovada pelo dono do projeto.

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

## Fase 2 — Projetos e datasets

- **Branches:** `docs/*` (guia e ADR-0014), `feature/projects`, `feature/datasets`,
  `fix/english-api-messages`, `feature/projects-ui` → `develop`
- **Status:** concluída e aprovada pelo dono do projeto.

### Entregas
- **Didática:** guia para iniciantes em `docs/aprendizado/` (visão geral da
  Fase 1 e capítulo da Fase 2); comentários em português explicando o porquê.
- **Projetos:** CRUD com isolamento por dono (404 para projeto alheio), soft
  delete e nome único entre projetos ativos (índice único parcial).
- **Datasets (ADR-0014):** upload multipart com limite de tamanho verificado
  durante a cópia, checksum SHA-256, conferência de assinatura (xlsx sem
  macros, Parquet `PAR1`, texto sem bytes nulos) e chave de armazenamento
  gerada pelo servidor. Processamento com `BackgroundTasks` +
  `asyncio.to_thread`: leitura de CSV (codificação e separador detectados,
  vírgula decimal com `;`), XLSX, Parquet e JSON/JSON Lines, normalização de
  nomes de colunas, gravação em Parquet em blocos de 10.000 linhas e perfil.
  Datasets interrompidos por desligamento viram `failed` ao iniciar a API.
- **Perfil:** tipo de cada coluna, vazios, valores distintos, estatísticas
  numéricas (média, desvio padrão amostral, quartis, mín./máx.), histograma,
  valores mais frequentes, intervalo de datas e alertas de qualidade
  (vazios, constante, linhas repetidas, identificador).
- **API:** listas por projeto e geral, detalhe com perfil, preview paginado
  lendo só os blocos necessários do Parquet, exclusão e `/overview` com
  contagens reais.
- **Frontend:** páginas de projetos (criar, editar, apagar), página do
  projeto com upload por arrastar e soltar e barra de progresso, lista de
  datasets com acompanhamento automático do status, explorador do dataset
  (resumo, colunas com histogramas, linhas paginadas, qualidade) e visão
  geral com números reais. Projects e Datasets habilitados na navegação.

### Verificação
- Backend: `ruff check`, `ruff format` e `mypy app` limpos; `pytest` com 117
  testes passando (PostgreSQL e Redis reais).
- Migrations: `upgrade → downgrade 0002 → upgrade` e `alembic check` sem
  diferenças.
- Frontend: `lint`, `format:check` e `typecheck` limpos; Vitest com 124
  testes passando; `pnpm build` gerando as rotas novas (`/projects/[id]` e
  `/datasets/[id]` com prerender parcial).
- E2E: 10 testes Playwright passando contra a stack real, incluindo o fluxo
  projeto → upload de CSV → perfil (média 25 e desvio padrão 12,91 conferidos
  à mão) → linhas → exclusão, com verificação axe sem violações.
- Telas revisadas por capturas de tela (projeto, explorador, linhas,
  qualidade e visão geral).

### Problemas encontrados e corrigidos
- A sessão do banco do pedido de upload ficava aberta durante a tarefa em
  segundo plano; agora fecha ao fim da função da rota (`scope="function"`).
- A API não subia com o banco sem migrations (limpeza de datasets
  interrompidos no início); agora registra um aviso e segue.
- Mensagens novas da API estavam em português enquanto o restante da
  interface está em inglês; padronizadas em inglês.
- `STORAGE_ROOT` padrão (`/data/storage`) só existia no Docker; fora dele o
  padrão passou a ser `backend/storage` (ignorada pelo git).
- Colunas de números inteiros com valores todos diferentes (ex.: `cliente_id`)
  não eram apontadas como identificador.
- O botão do menu da conta tinha nome acessível diferente do texto visível
  (detectado pelo axe na nova página).


## Fase 3 — Análises com agentes

- **Branches:** `docs/*` (ADR-0015), `feature/analysis-tools`,
  `feature/analysis-engine`, `feature/llm-agents`, `feature/analysis-ui`,
  `fix/e2e-format`, `docs/phase-3` → `develop`
- **Status:** concluída e aprovada pelo dono do projeto.

### Entregas
- **ADR-0015:** motor de análise simples, com duas tabelas, `BackgroundTasks`,
  tarefas sequenciais em ordem topológica, registro imutável de ferramentas,
  templates e agentes do Google ADK opcionais.
- **Ferramentas (pandas):** Data engineer (visão das colunas, vazios, linhas
  repetidas, tipos misturados) e Data analyst (estatísticas descritivas,
  correlação Pearson/Spearman, valores mais comuns, resumo por grupo,
  tendência no tempo). Resultado padronizado em fatos, tabelas e notas.
- **Plano:** validação de ferramenta, parâmetros (`extra="forbid"`), colunas,
  limite de 12 tarefas e dependências, com detecção de ciclos. Templates para
  `exploratory` e `data_quality`.
- **Motor:** tarefa com falha leva as dependentes a `skipped` sem descartar o
  resto; cancelamento verificado entre tarefas; análises interrompidas por
  reinício viram `failed` ao subir a API.
- **Agentes (Google ADK 2.17):** Orchestrator com `output_schema` gera o plano,
  que passa pelo validador; uma nova tentativa com o retorno dos problemas e,
  depois, o template com aviso. Data engineer e Data analyst só interpretam
  números já calculados. Modelos Gemini ou Claude escolhidos pelo nome em
  `LLM_DEFAULT_MODEL` com a chave correspondente; sem chave, nenhum modelo é
  usado. `llm_configured` passou a ser verdadeiro só para esses dois
  provedores.
- **API:** iniciar (202), listar por dataset e geral, detalhe com tarefas e
  cancelar; isolamento por dono (404), dataset não pronto (409), pergunta sem
  LLM (422) e uma análise ativa por dataset (409).
- **Frontend:** formulário de análise na página do dataset (pergunta só com
  LLM configurado), página da análise com acompanhamento automático, passos
  numerados, resultados, interpretação ou aviso de ausência, cancelamento, e
  seção Analyses habilitada na navegação.
- **Didática:** capítulo `docs/aprendizado/fase-3.md`.

### Verificação
- Backend: `ruff check`, `ruff format` e `mypy app` limpos; `pytest` com 159
  testes passando (PostgreSQL e Redis reais), incluindo números das análises
  comparados com o pandas e agentes do ADK executados com um modelo
  roteirizado.
- Migrations: `upgrade → downgrade 0003 → upgrade` e `alembic check` sem
  diferenças.
- Frontend: `lint`, `format:check` e `typecheck` limpos; Vitest com 136
  testes passando; `pnpm build` gerando `/analyses` e `/analyses/[id]`.
- E2E: 11 testes Playwright passando contra a stack real, incluindo envio de
  CSV → análise exploratória → média 25 e desvio padrão 12,91 na tabela de
  estatísticas, com verificação axe sem violações.
- Telas revisadas por capturas de tela (página do dataset e da análise).
- CI do GitHub Actions verde nos 5 jobs em `develop` (commit `6f92028`).
- **Não verificado:** chamadas a Gemini ou Claude reais, por falta de chave
  durante o desenvolvimento.

### Problemas encontrados e corrigidos
- Um merge foi enviado com o `pytest` mostrando erros, escondidos por um
  `| tail` sem `pipefail`; a causa era o PostgreSQL parado, e a suíte passou
  depois de reiniciá-lo. Os comandos passaram a usar `set -o pipefail`.
- Ao voltar para a página do dataset, a lista de análises mostrava
  "Running" para uma análise já concluída; as listas agora são recarregadas
  quando a análise termina.
- Um arquivo E2E fora do padrão do Prettier quebrou o job de frontend da CI;
  corrigido em `fix/e2e-format`.

## Fase 4 — Especialistas em ciência de dados

- **Branches:** `docs/*` (ADR-0016), `feature/heavy-tools`,
  `fix/heavy-tool-threads`, `feature/statistics-tools`,
  `feature/anomaly-detection`, `feature/ml-engine`, `feature/charts`,
  `feature/report-agent`, `feature/specialists-ui`, `docs/phase-4` → `develop`
- **Status:** concluída e aprovada pelo dono do projeto.

### Entregas
- **ADR-0016:** ferramentas pesadas em processo filho com limites, SciPy e
  scikit-learn, especificação própria de gráficos com Plotly só no
  frontend, relatório com conferência de números; XGBoost, modelos salvos,
  DBSCAN e anomalias em séries temporais adiados.
- **Ferramentas pesadas:** processo `spawn` com limite de memória
  (`RLIMIT_AS`), tempo limite com encerramento do processo, um processo por
  vez e amostra com semente fixa acima de `HEAVY_TOOL_MAX_ROWS`; os três
  limites configuráveis pelo `.env`.
- **Statistician (SciPy):** normalidade (Shapiro-Wilk), comparação de grupos
  com escolha do teste pelos pressupostos (Welch, Mann-Whitney, ANOVA,
  Kruskal-Wallis; Levene), associação (qui-quadrado ou Fisher; V de Cramér)
  e correlação com valor-p; tamanho de efeito em todos. Tipo `statistical`.
- **Anomaly detector:** IQR, Z-score robusto (MAD), Isolation Forest e LOF,
  com severidade e colunas que explicam cada linha. Tipo `anomaly_detection`.
- **ML engineer (scikit-learn):** detecção de regressão ou classificação,
  seleção de colunas, divisão estratificada ou temporal, baseline contra
  modelo linear, Random Forest e Gradient Boosting com validação cruzada em
  5 partes, regra de recomendação pelo desvio padrão, importância por
  permutação e relatório por classe; agrupamento K-Means pelo silhouette sem
  coluna-alvo. Tipo `machine_learning` com `target_column` validada (422
  `invalid_target`).
- **Gráficos:** `ToolResult.charts` com histograma, barras, linha,
  dispersão, boxplot e mapa de calor, validados pelo Pydantic; renderização
  com `plotly.js-cartesian-dist-min` carregado sob demanda, cores por tokens
  e tabela com os mesmos dados.
- **Report agent:** destaques determinísticos e etapas com problema em
  `analyses.report`; resumo executivo do LLM aceito só quando todo número
  confere com os resultados, com uma nova tentativa e, depois, relatório só
  com dados.
- **Frontend:** novos tipos no formulário, escolha da coluna a prever,
  relatório no topo da análise, gráficos nos passos e números muito
  pequenos em notação científica.
- **Banco:** migrations 0005 a 0008 (novos tipos, `target_column`, `report`).
- **Didática:** capítulo `docs/aprendizado/fase-4.md`.

### Verificação
- Backend: `ruff check`, `ruff format` e `mypy app` limpos; `pytest` com 220
  testes passando (PostgreSQL e Redis reais), com valores conferidos à mão
  nos testes estatísticos e de anomalias, relações plantadas nos testes de
  ML e o resumo com número inventado recusado e pedido de novo.
- Migrations: `upgrade → downgrade → upgrade` de cada nova revisão (0005 a
  0008) e `alembic check` sem diferenças.
- Frontend: `lint` e `typecheck` limpos; Vitest com 158 testes passando;
  `pnpm build` concluído.
- E2E: 12 testes Playwright passando contra a stack real, incluindo o
  gráfico desenhado pelo Plotly com a tabela alternativa, verificação axe
  sem violações e uma análise de machine learning com coluna escolhida.
- Telas revisadas por capturas de tela (análises exploratória, estatística,
  de anomalias e de machine learning).
- CI do GitHub Actions verde nos 5 jobs em `develop` (commit `b41fb82`).
- **Não verificado:** chamadas a Gemini ou Claude reais (resumo e
  interpretações), por falta de chave durante o desenvolvimento.

### Problemas encontrados e corrigidos
- A CI falhou porque o limite de memória era aplicado antes da leitura do
  Parquet e o PyArrow não conseguia criar suas threads. Reproduzido com 32
  MB, corrigido em `fix/heavy-tool-threads` (ler, limitar e calcular com uma
  thread) e coberto por teste de regressão.
- Uma Random Forest com 80 mil linhas levou cerca de 31 s por treino com uma
  thread; cada árvore passou a usar no máximo 10 mil linhas.
- A barra de botões do Plotly tinha botões focáveis dentro de uma área
  `aria-hidden` (violação do axe) e um botão que envia o gráfico para um
  serviço externo; ela foi removida.
- Valores-p minúsculos apareciam como uma fila de zeros; números abaixo de
  0,0001 passaram a usar notação científica.


## Fase 5 — A experiência de execução

- **Branches:** `docs/*` (ADR-0017), `feature/analysis-events`,
  `feature/event-stream`, `feature/conversations`, `feature/workspace`,
  `fix/event-stream-session`, `feature/execution-views`,
  `feature/agent-monitoring`, `feature/history`, `docs/phase-5` → `develop`
- **Status:** concluída e aprovada pelo dono do projeto.

### Entregas
- **ADR-0017:** eventos gravados no banco, SSE com consulta ao banco a cada
  1 s (sem Redis pub/sub), conversas cuja resposta é sempre uma análise
  calculada, workspace, plano em grafo e linha do tempo, abas só para
  conteúdo existente, monitoramento e histórico; aprovação de tarefas (5.6)
  adiada e 5.8 já entregue na Fase 4.
- **Eventos da análise:** tabela `analysis_events` com `sequence` única por
  análise, gravada na mesma transação de cada mudança de estado (plano,
  início, fim, falha e pulo de cada passo, fim da análise, interrupção por
  reinício), com `duration_ms` medido no servidor.
- **SSE:** `GET /analyses/{id}/events` com replay por `Last-Event-ID`,
  `retry` de 3 s, heartbeat a cada 15 s, limite de 30 min e fechamento
  quando a análise termina; dono verificado antes de abrir o stream;
  intervalos configuráveis pelo `.env`.
- **Cliente de eventos:** `useAnalysisEvents` com `EventSource`, indicador
  "Live updates" e volta ao polling de 2 s quando o stream falha.
- **Conversas:** tabelas `conversations` e `messages`; enviar uma mensagem
  inicia uma análise do dataset escolhido (do mesmo projeto); o título vem
  da primeira mensagem.
- **Workspace** (`/projects/{id}/workspace`): chat com cartões das análises
  (status, resumo conferido ou fatos calculados), contexto do dataset
  (linhas, colunas e tipos do perfil) e execução ao vivo; abas abaixo de
  `lg`.
- **Plano e linha do tempo:** grafo em colunas por profundidade de
  dependência com linhas SVG e texto equivalente para leitores de tela;
  linha do tempo por passo com horário, agente, duração e resultado, a
  partir dos eventos ou, sem eles, das datas gravadas.
- **Resultados em abas:** Report, Steps, Charts e Plan & timeline, só
  quando há conteúdo.
- **Monitoramento** (`GET /agents`, página `/agents`): passos concluídos,
  com falha e pulados, taxa de sucesso, média e mediana de duração
  (`percentile_cont`), última execução e ferramentas do registro; agente
  sem execução aparece sem números.
- **Histórico** (`/history`): `GET /analyses` com filtros de projeto,
  dataset, tipo e status, `limit` (até 200) e `offset`; comparação de duas
  análises pelos fatos do relatório, alinhados por passo e rótulo.
- **Banco:** migrations 0009 (`analysis_events`) e 0010 (`conversations`,
  `messages`).
- **Didática:** capítulo `docs/aprendizado/fase-5.md`.

### Verificação
- Backend: `ruff check`, `ruff format` e `mypy app` limpos; `pytest` com 239
  testes passando (PostgreSQL e Redis reais), incluindo a ordem exata dos
  eventos, replay e heartbeat do SSE, privacidade de eventos, conversas,
  monitoramento e histórico, e média e mediana conferidas com durações
  conhecidas.
- Migrations: `upgrade → downgrade → upgrade` de 0009 e 0010 e
  `alembic check` sem diferenças.
- Frontend: `lint` e `typecheck` limpos; Vitest com 193 testes passando;
  `pnpm build` concluído.
- E2E: 15 testes Playwright passando contra a stack real (workspace também
  em tamanho de celular, plano e linha do tempo, monitoramento, histórico
  com comparação), com verificação axe; a suíte inteira passou em execuções
  repetidas sem novas tentativas.
- Eventos chegando um a um pelo servidor do Next.js conferidos com um
  script manual e cobertos por teste E2E (resposta sem compressão).
- Telas revisadas por capturas de tela (workspace largo e de celular, plano
  e linha do tempo, histórico com comparação).
- CI do GitHub Actions verde nos 5 jobs em `develop` (commit `7a0230e`).
- **Não verificado:** chamadas a Gemini ou Claude reais (pergunta do chat
  lida pelo planejador), por falta de chave durante o desenvolvimento.

### Problemas encontrados e corrigidos
- Os eventos chegavam todos no fim da análise: o servidor do Next.js
  comprimia o stream. Corrigido com `Cache-Control: no-cache, no-transform`.
- Recarregar a página com o stream aberto podia deslogar a pessoa: o erro
  do `EventSource` disparava uma renovação de sessão, o servidor trocava o
  token e a página, já fechando, descartava o cookie novo. Achado pela
  sessão trocada no mesmo segundo do recarregamento; corrigido em
  `fix/event-stream-session` (consulta comum, que só renova com token
  expirado).
- A verificação axe falhava às vezes ao medir um aviso (toast) no meio da
  animação de saída; avisos saindo da tela ficam fora da verificação.
- Duas regiões chamadas "Plan" na mesma página (violação do axe); o grafo
  passou a se chamar "Plan diagram".

## Fase 6 — Relatórios e modelos

- **Branches:** `docs/*` (ADR-0018), `feature/report-export`,
  `feature/reports-ui`, `fix/report-route-format`, `feature/model-registry`,
  `feature/predictions`, `feature/models-ui`, `docs/phase-6` → `develop`
- **Status:** concluída e aprovada pelo dono do projeto.

### Entregas
- **ADR-0018:** relatório = análise concluída (sem tabela `reports`), PDF
  gerado a cada download, registro só do modelo recomendado com versões,
  arquivo joblib aberto só com hash conferido, previsões validadas pelo
  `input_schema` e não gravadas; XGBoost continua adiado.
- **PDF:** Jinja2 (com autoescape) → HTML → WeasyPrint, com `url_fetcher` que
  recusa qualquer recurso externo; resumo conferido, destaques, problemas e,
  por passo, interpretação, fatos, notas e tabelas (até 50 linhas, com aviso
  do restante) e títulos dos gráficos. Pango, HarfBuzz e DejaVu instalados
  na imagem Docker do backend e nos jobs de backend e E2E da CI.
- **CSV:** `GET /reports/{id}/download?format=csv&task=&table=` com textos
  iniciados por `=`, `+`, `-`, `@`, tab ou retorno de carro neutralizados;
  nome de arquivo restrito a letras, números e hífens; `Cache-Control:
  private, no-store`.
- **Relatórios na tela:** `GET /reports` (análises concluídas com
  relatório), páginas `/reports` e `/reports/{id}` com download do PDF e de
  cada tabela pelo cliente da API (sessão renovada, erro em aviso) e link
  "Open report" na análise.
- **Registro de modelos:** tabela `ml_models` (migration 0011) com
  `artifact_sha256`, `classes` e `training_rows` e sem `status`; o processo
  filho do treino grava o pipeline recomendado no caminho escolhido pelo
  motor e devolve descrição e hash; a linha é criada na mesma transação que
  conclui o passo; versão por projeto e alvo, sem reutilizar números;
  `GET /models`, `GET /models/{id}` e `DELETE /models/{id}` (exclusão
  lógica que apaga o arquivo) com escopo do dono.
- **Previsões:** `POST /models/{id}/predict` (um registro) e
  `POST /models/{id}/predict/batch` (CSV UTF-8 até `PREDICT_MAX_BYTES` e
  `PREDICT_MAX_ROWS`); valores conferidos antes de abrir o modelo (colunas
  ausentes, números, sim/não, vazios como ausentes, colunas extras e
  categorias desconhecidas com aviso); hash conferido antes do `joblib.load`
  (`409 model_unavailable` se não bater); uma previsão por vez numa thread.
- **Modelos na tela:** `/models` com comparação de dois a quatro modelos do
  mesmo tipo de problema (melhor valor pelo sentido de cada métrica, aviso
  de dados diferentes) e `/models/{id}` com métricas, dados do treino,
  colunas, formulário de previsão, previsão de arquivo com download e
  exclusão. O menu agora liga todas as seções.
- **Documentação:** `docs/database/data-model.md` com os desvios da fase,
  `docs/api/api-overview.md` com as rotas novas, `.env.example` com os
  limites do lote e o capítulo `docs/aprendizado/fase-6.md`.

### Verificação
- Backend: `ruff check`, `ruff format` e `mypy app` limpos; `pytest` com 297
  testes passando (PostgreSQL e Redis reais), incluindo PDF sem buscas
  externas mesmo com `<img>` injetado, fórmulas neutralizadas, modelo
  gravado pelo processo filho com hash conferido, arquivo alterado recusado,
  versões 1, 2 e 3 depois de excluir a 2, nenhum modelo quando nada vence o
  baseline, previsão `quantidade = 3 → preco = 30` e privacidade de
  relatórios, modelos e previsões.
- Migration 0011: `upgrade → downgrade → upgrade` e `alembic check` sem
  diferenças.
- Frontend: `lint`, `typecheck` e Prettier limpos; Vitest com 209 testes
  passando; `pnpm build` concluído.
- E2E: 17 testes Playwright passando contra a stack real, incluindo baixar o
  PDF (começa com `%PDF`) e um CSV com as colunas da tela, e treinar duas
  versões, compará-las, prever uma linha e um arquivo e baixar o resultado,
  com verificação axe.
- PDF e telas revisados por imagem (PDF de exemplo, relatório, lista de
  modelos com comparação, página do modelo).
- CI do GitHub Actions verde nos 5 jobs em `develop` (commit `ecf5939`),
  incluindo o build da imagem Docker com as bibliotecas do PDF.
- **Não verificado:** o aumento de tamanho da imagem Docker (a ADR estimou
  40 a 60 MB; o Docker não roda no ambiente de desenvolvimento usado, e a CI
  só confirma que a imagem é construída e sobe).

### Problemas encontrados e corrigidos
- Tabelas de 50 linhas pulavam inteiras para a página seguinte do PDF,
  deixando um espaço em branco (`break-inside: avoid`); agora só o título
  fica junto da tabela e o cabeçalho se repete em cada página. Achado ao
  converter o PDF em imagem.
- O rodapé do PDF saía com fonte serifada; a fonte passou a ser definida
  também nas margens da página.
- Um arquivo de rota foi integrado fora do padrão do Prettier; corrigido em
  `fix/report-route-format` (a CI pegaria o problema).
- Num CSV com uma linha só, o erro não dizia o número da linha; agora todo
  erro de arquivo diz a linha.

## Fase 7 — Qualidade, segurança e desempenho

- **Branches:** `docs/*` (ADR-0019), `security/route-coverage`,
  `feature/rate-limits`, `feature/llm-usage`, `feature/telemetry`,
  `feature/retention`, `feature/agent-evals`, `perf/large-datasets`,
  `test/e2e-flows`, `docs/phase-7` → `develop`
- **Status:** concluída e aprovada pelo dono do projeto.

### Entregas

- **ADR-0019:** escopo da fase (itens 7.1 a 7.7), limites padrão, retenção
  com prazos, telemetria opcional, avaliação versionada e benchmark.
- **Segurança:** teste que percorre o OpenAPI e confere 404 para recurso
  alheio em toda rota com id e 403 `csrf_failed` em toda rota que altera algo
  (exceto cadastro, login e senha); dados enviados ao LLM em bloco marcado,
  com crases escapadas; explicação ou resumo com link ou número sem origem é
  descartado; nomes vindos dos dados escapados antes do Plotly;
  Content-Security-Policy no Next.js; planilha XLSX recusada se o conteúdo
  descompactado passar de `XLSX_MAX_UNPACKED_BYTES`; job `security` na CI com
  gitleaks, pip-audit e `pnpm audit`; revisão em
  `docs/security/security-review.md`.
- **Limites por pessoa:** upload, criação de análise, mensagem de conversa,
  previsão e download de relatório, mais um limite geral por minuto na API;
  `429 rate_limited` com `Retry-After`; o pedido passa se o Redis cair.
- **Uso do LLM:** tabela `llm_calls` (migration 0012), tokens e duração de
  cada chamada, custo estimado por `LLM_PRICES`, orçamento
  `LLM_MAX_TOKENS_PER_ANALYSIS` (ao acabar, as ferramentas continuam e o texto
  para, com nota); uso e orçamento na tela da análise.
- **Telemetria:** OpenTelemetry ligado só com `OTEL_EXPORTER_OTLP_ENDPOINT`;
  spans do FastAPI, da análise e de cada passo; conteúdo das mensagens do LLM
  sempre fora dos spans.
- **Retenção:** job diário (`RETENTION_INTERVAL_HOURS`) e comando
  `python -m app.retention`; apaga projetos, datasets e modelos excluídos há
  mais de 30 dias, eventos de análise (90), sessões (30), tokens de senha (7)
  e auditoria (365); trava `pg_try_advisory_xact_lock`; arquivos apagados
  depois do commit; registro `retention.purged` na auditoria; a tela avisa
  quando o registro de eventos de uma análise já expirou.
- **Avaliação dos agentes:** conjunto `evals/v1` com seis casos sintéticos
  (incluindo prompt injection no nome de coluna e nos valores), modo
  `template` no CI e modo `llm` à mão, com recusa clara sem chave; relatório
  JSON e Markdown em `backend/evals/results/`.
- **Desempenho:** `scripts/benchmark.py` com 100 mil, 1 milhão e 5 milhões
  de linhas; correções medidas no LOF, nas explicações das anomalias, na
  leitura da amostra das ferramentas pesadas e na normalização da ingestão
  (`docs/development/performance.md`).
- **E2E:** fluxo de projetos (criar, renomear, excluir com confirmação) com
  outra pessoa vendo "Project not found" no link; cancelamento de análise;
  sessão mantida ao recarregar; falha em caso de bloqueio da CSP; os 8 fluxos
  mapeados em `docs/planning/acceptance-criteria.md`.
- **Documentação:** `limits.md`, `agent-evals.md`, `performance.md`,
  `security-review.md`, `api-overview.md` (429 e uso do LLM), nota de
  implementação em `data-model.md` e o capítulo `docs/aprendizado/fase-7.md`.

### Verificação

- Backend: `ruff check`, `ruff format` e `mypy app` limpos (96 arquivos);
  `pytest` com 346 testes passando (PostgreSQL e Redis reais).
- Migration 0012: `upgrade → downgrade → upgrade` e `alembic check` sem
  diferenças.
- Frontend: `lint` e `typecheck` limpos; Vitest com 218 testes passando;
  `pnpm build` concluído.
- E2E: 19 testes Playwright passando contra a stack real, com a CSP ligada e
  axe em cada página visitada.
- Conjunto de avaliação v1: 6 de 6 casos passando no modo `template`.
- Benchmark executado na máquina de desenvolvimento (4 vCPUs, 15 GB); em 5
  milhões de linhas a ingestão foi de 27,5 s e 3.264 MB para 9,1 s e
  2.082 MB, e a análise de 99,1 s para 41,0 s, com pico de 4,5 GB para
  3,2 GB.
- gitleaks, pip-audit e `pnpm audit --prod --audit-level high` sem achados.
- Comando de retenção executado contra o banco `datamind_e2e`.
- CI do GitHub Actions verde nos 6 jobs em `develop` (commit `0c880d0`):
  backend, frontend, segurança, tipos da API, E2E e stack Docker Compose.
- **Não verificado:** o modo `llm` da avaliação (precisa de chave de API) e
  a exportação de traces para um coletor OpenTelemetry real (testada com um
  exportador em memória).

### Problemas encontrados e corrigidos

- O primeiro teste de vazamento da telemetria passava mesmo com a gravação de
  conteúdo ligada: o ADK só grava o conteúdo com as variáveis experimentais
  do GenAI. O teste passou a ligá-las para provar que o código as desliga.
- O registro de log `reset_tokens` da retenção era escondido pelo filtro de
  segredos (a palavra "token"); renomeado para `password_resets`.
- Na auditoria da retenção, a contagem de arquivos saía 0 porque os arquivos
  só são apagados depois do commit; agora conta os arquivos agendados.
- O axe achou páginas "not found" sem título `h1`; o estado vazio ganhou o
  nível do título.
- Local Outlier Factor levava 140 s em 100 mil linhas; `iqr_outliers`, 55 s
  em 5 milhões; a normalização da ingestão, 21 s. Corrigidos com medição
  antes e depois.
- A primeira medição de memória do benchmark herdava a memória do processo
  que gerava o CSV; a geração passou para um processo próprio.

### Pendência real

- **Limpeza de dados (fluxo 4 da ADR-0019):** a ADR prevê um fluxo E2E de
  "aplicar limpeza e ver a nova versão", mas a limpeza (versão N+1 do
  dataset, ADR-0007) não foi implementada em nenhuma fase. Implementá-la é
  uma funcionalidade nova e depende de decisão do dono do projeto.
  **Resolvida depois**, com a ADR-0020 (seção seguinte).

## Limpeza de dados e versões do dataset (ADR-0020)

- **Status:** implementada e aprovada pelo dono do projeto.

### Entregas

- **ADR-0020** (aceita): limpeza como ação da pessoa num formulário, nunca
  passo de um plano do LLM; catálogo fechado de seis operações; cada limpeza
  cria a versão N+1 sem alterar a base.
- **Versões** (migration 0013): `dataset_versions` ganhou `status`,
  `error_message`, `parent_version_id`, `created_by`, `column_count`,
  `profile` e `transformation_metadata`; as versões existentes ficaram
  `ready` com o perfil do dataset. A versão atual é a de maior número que está
  pronta; o dataset guarda uma cópia dela. Ao ligar, versões interrompidas
  falham sem mexer no dataset.
- **Operações** (`app/services/cleaning.py`): remover linhas repetidas,
  remover linhas com vazio, preencher vazios (média, mediana, mais comum ou
  valor), remover colunas, mudar o tipo (contando o que não converte; datas
  só em ISO) e tirar espaços. União discriminada do Pydantic com
  `extra="forbid"`; receita conferida passo a passo contra as colunas daquele
  ponto; sem `eval` nem expressões livres.
- **API:** `GET /datasets/{id}/versions`, `GET /datasets/{id}/versions/{n}`,
  `POST /datasets/{id}/versions` (`202`, `422 invalid_recipe` sem gravar nada,
  `409 version_in_progress`, `dataset_not_ready`, `too_many_versions`,
  `version_not_ready`), `?version=` na prévia e `dataset_version_id` em
  `POST /analyses` (`422 invalid_version`). Escopo do dono, CSRF, limite
  `RATE_LIMIT_ANALYSES_PER_HOUR`, auditoria `dataset.version_created` e os
  limites `DATASET_MAX_VERSIONS` e `CLEANING_MAX_OPERATIONS`. O motor passou a
  planejar com o perfil da versão analisada, não com o do dataset.
- **Tela:** aba Versions com a receita e o que cada passo mudou (números do
  servidor); editor em que cada passo só oferece as colunas existentes
  naquele ponto e mostra fatos do perfil da base; diálogo que lista os passos
  antes de criar; problemas da receita recusada mostrados no editor;
  seletores de versão em Rows e em Run analysis; a análise informa qual
  versão leu.
- **E2E:** `cleaning.spec.ts` cobre o fluxo 4 (criar a versão 2, conferir os
  números, ler as linhas das duas versões e analisar a versão 1), com axe no
  editor, no diálogo e na lista.
- **Documentação:** `api-overview.md`, `data-model.md`, `limits.md`,
  critérios de aceitação (fluxo 4 coberto), `.env.example`,
  `docker-compose.yml` e o capítulo `docs/aprendizado/limpeza.md`.

### Verificação

- Migration 0013: `upgrade → downgrade → upgrade` e `alembic check` sem
  diferenças no banco `datamind_e2e`; as 260 versões existentes ficaram
  `ready` com perfil.
- Backend: `ruff check`, `ruff format` e `mypy app` limpos (99 arquivos);
  `pytest` com 383 testes passando, entre eles 21 de unidade das operações
  (valores conferidos à mão, como a média 27,5) e 16 de integração das
  versões e da limpeza (base intacta byte a byte, falha deixa o dataset
  `ready`, receita inválida não grava nada, 404 para outra pessoa).
- Frontend: `lint`, `typecheck` e `format:check` limpos; Vitest com 234
  testes passando; `pnpm build` concluído.
- E2E: 20 testes Playwright passando contra a stack real.
- CI do GitHub Actions em `develop` (commit `e52a280`): backend, frontend,
  tipos da API, E2E e stack Docker Compose verdes. O job de segurança falhou
  só pelo alerta CVE-2026-137940 do Pillow 13.0.0 (dependência do
  WeasyPrint), publicado no mesmo dia e ainda sem versão corrigida.

### Problemas encontrados e corrigidos

- O motor montava o plano com o perfil do dataset (a versão atual) mesmo
  quando a análise lia outra versão; passou a usar o perfil da versão
  analisada.
- A mensagem de interrupção das versões dizia "Upload the file again"; a
  limpeza ganhou a própria mensagem.
- A tela só recarregava o dataset ao ver uma versão sair de `processing`;
  uma limpeza rápida terminava antes da primeira consulta e o resumo ficava
  com as linhas antigas (o E2E falhou em 1 de 3 execuções). Agora compara a
  versão atual; um teste de unidade cobre o caso rápido.
- Uma lista de passos dentro da descrição do diálogo (`<p>`) seria HTML
  inválido; o diálogo de confirmação ganhou uma área para conteúdo extra.

## Fase 8 — Docker de produção

- **Status:** implementada e aprovada pelo dono do projeto.

### Entregas

- **ADR-0021** (aceita): complemento `docker-compose.prod.yml`, Caddy para o
  HTTPS, backup e restauração por scripts e a stack de produção testada na
  CI.
- **Complemento de produção** (8.1, 8.2): todos os serviços `read_only`, com
  `cap_drop: ALL`, `no-new-privileges`, limites de memória, CPU e processos
  (variáveis `*_MEMORY_LIMIT` e `*_CPUS`) e logs `json-file` de 5 × 10 MB.
  O PostgreSQL recebe só `CHOWN`, `DAC_OVERRIDE`, `FOWNER`, `SETGID` e
  `SETUID`; o Caddy só `NET_BIND_SERVICE`; o Redis roda como `redis` com
  `maxmemory 128mb` e `allkeys-lru`. `/tmp` (e `/app/.next/cache`,
  `/var/run/postgresql`) em tmpfs; `XDG_CACHE_HOME=/tmp/cache` para o
  WeasyPrint. `FRONTEND_BASE_URL` e `CORS_ORIGINS` viram `https://DOMAIN`.
- **Caddy** (`infrastructure/caddy/Caddyfile`): único serviço publicado (80,
  443 e 443/udp), certificado do Let's Encrypt para `DOMAIN` ou da CA
  interna para `localhost`, HSTS, sem o cabeçalho `Server`, SSE sem buffer.
- **Scripts** (8.3): `backup.sh` (banco com `pg_dump --format=custom`,
  depois o volume `storage` em `.tar.gz`, depois `SHA256SUMS`; pasta 700 e
  arquivos 600; `/backups/` no `.gitignore`), `restore.sh` (confere os
  checksums, pede confirmação ou `--yes`, recria o banco e carrega numa
  transação só, troca o `storage`, sobe tudo) e `smoke-test.sh` (HTTP →
  HTTPS, cabeçalhos de segurança, `/health/ready`, páginas internas pedem
  login).
- **CI** (8.4): o job Docker sobe com o complemento e `DOMAIN=localhost`,
  roda o teste de fumaça por HTTPS, confere com `docker inspect` que todos os
  containers estão `read_only`, sem capabilities e com limite de memória e
  que a API e o frontend não rodam como root, cria uma conta (com um
  `X-Forwarded-For` falso que não pode aparecer na sessão), faz o backup,
  apaga os volumes, restaura e entra com a conta.
- **Documentação:** `docs/operations/` (`deploy.md`, `backup-restore.md`,
  `upgrade.md`, `variables.md`), `.env.example`, README e o capítulo
  `docs/aprendizado/fase-8.md`.

### Verificação

- Um _daemon_ Docker ligado no ambiente de desenvolvimento rodou a stack de
  produção completa (imagens construídas aqui; só para o teste local, o
  Dockerfile recebeu a CA do proxy deste ambiente e o `uv` instalado, sem
  mudar os arquivos do repositório).
- Teste de fumaça por HTTPS passando; `docker inspect`: os cinco containers
  com `ReadonlyRootfs=true`, `CapDrop=[ALL]`, limites de memória (4 GB, 1 GB,
  512 MB, 256 MB, 256 MB), `no-new-privileges`, limite de processos (256,
  200, 100, 100, 50) e log `json-file` 10m × 5; API e frontend com uid 10001, Redis como `redis`.
- Com o sistema de arquivos só de leitura funcionaram: upload e ingestão de
  um CSV, uma limpeza criando a versão 2, um PDF do WeasyPrint e um processo
  `spawn` (o das ferramentas pesadas). `touch /app/teste` falha com
  "Read-only file system"; `touch /tmp/teste` funciona.
- Login com `X-Forwarded-For: 203.0.113.9`: a sessão guardou o endereço
  real (`172.18.0.1`), não o falso.
- Backup → `down --volumes` → `up` → restauração: a conta entra de novo, a
  versão 1 do dataset volta com 3 linhas e a versão 2 com 2. Um backup com
  um byte a mais no `.tar.gz` é recusado pelo `sha256sum` antes de mexer em
  qualquer coisa; responder "no" na confirmação cancela.
- Os passos do job Docker da CI, extraídos do próprio `ci.yml`, passaram
  todos aqui a partir de um `.env` novo; `actionlint` sem avisos no
  workflow.
- CI do GitHub Actions em `develop` (commit `5ad2a60`): os seis jobs verdes
  (backend, frontend, tipos da API, segurança, E2E e "Docker Compose stack
  (production)", com o backup e a restauração de verdade).

### Problemas encontrados e corrigidos

- O Compose recusa `pids_limit` junto com `deploy.resources.limits`; o
  limite de processos foi para `deploy.resources.limits.pids`.
- O Caddy tentava instalar a CA interna no sistema e falhava no container só
  de leitura; o `Caddyfile` ganhou `skip_install_trust`.
- O primeiro push do job da CI usava `${{ runner.temp }}` no `env` do job,
  onde esse contexto não existe: o GitHub recusou o workflow e não rodou
  nenhum job. Os caminhos passaram a ser definidos num passo
  (`$RUNNER_TEMP` → `$GITHUB_ENV`).

### Diferenças em relação ao texto da ADR-0021

- A restauração apaga e recria o banco (`dropdb`/`createdb`) e roda
  `pg_restore --single-transaction`, em vez de `pg_restore --clean`: assim
  uma falha no meio não deixa o banco pela metade.
- O backup do `storage` roda o `tar` num container temporário da API com o
  volume montado como no serviço, não só para leitura.
- Além do previsto: `smoke-test.sh` (usado pela CI e por quem instala) e a
  verificação do `X-Forwarded-For` falso.


## Português e inglês (ADR-0022)

Pedido do dono: o site inteiro em português ou em inglês, à escolha. A
ADR-0022 foi aprovada em 2026-12-23.

### O que foi feito

- **Interface:** todo texto das telas passa por `t()`, com o inglês como
  chave e o dicionário `frontend/src/i18n/pt.ts` (599 frases). O tipo das
  chaves faz o `typecheck` falhar se faltar tradução. Datas, números e
  tamanhos seguem o idioma (`Intl` em `pt-BR`). Seletor **EN | PT** no
  cabeçalho, nas telas de entrada e em Configurações; o idioma fica no
  cookie `dm-locale` e, sem ele, segue o `Accept-Language`. O servidor do
  Next.js já desenha a página no idioma certo, com `<html lang>` e o título
  da aba traduzidos.
- **Backend:** catálogo `backend/app/i18n.py` com a frase em inglês como
  chave e modelos para as frases com partes variáveis. A API traduz na
  resposta os resultados das ferramentas, títulos dos passos, notas,
  destaques do relatório, alertas do perfil, erros de processamento,
  descrições das ferramentas, nomes das métricas dos modelos, avisos das
  previsões, mensagens de erro e o PDF. Os nomes das colunas do dataset são
  protegidos.
- **LLM:** a análise grava o idioma do pedido (coluna `language`, migração
  0014); o plano, as explicações e o resumo saem nesse idioma, e a tela
  avisa quando ele é diferente do idioma atual. A conferência de números
  entende o formato brasileiro. Conjunto de avaliação v2 com três casos em
  português.

### Verificado

- Backend: `ruff check`, `ruff format --check` e `mypy` sem erros;
  `pytest` com 402 testes passando. Entre eles, um teste roda o plano
  padrão dos cinco tipos de análise e confere que toda frase escrita pelas
  ferramentas tem tradução, e quatro testes de integração cobrem resultados
  traduzidos com dados intactos, erros pelo `Accept-Language` e pelo cookie,
  o LLM recebendo o idioma `pt` e o título padrão da conversa.
- Frontend: `lint`, `typecheck` e `format:check` sem erros; 239 testes do
  Vitest passando; `build` sem erros.
- E2E: os 20 testes existentes passaram, e o novo `e2e/i18n.spec.ts` troca
  o site para português, confere os resultados calculados traduzidos, os
  nomes das colunas intactos, o `lang="pt-BR"`, a acessibilidade (axe) e a
  escolha mantida depois de recarregar.

### Diferenças em relação ao texto da ADR-0022

Registradas na seção "Notas de implementação" da própria ADR: sem `en.ts`
(o inglês é a chave), tradução dos resultados por modelos de frase em vez
de campos `key`/`params`, erros traduzidos pela mensagem em vez do código,
e a coluna `language` para o idioma do texto do LLM.

### Telas revisadas (ADR-0022, item 5)

- "Análises" e "Histórico" mostravam a mesma lista; ficou só **Análises**,
  com filtros e comparação. `/history` redireciona (308) para `/analyses`.
- Projetos em cartões clicáveis; agentes com ícone e barra de sucesso.
- Uma varredura do código achou textos que ainda saíam em inglês (montados
  com template strings ou escritos direto): títulos dos relatórios,
  confirmações de exclusão, avisos de envio, cabeçalhos das tabelas dos
  gráficos e outros. Todos passam por `t()`.
- Verificado: `lint`, `typecheck`, `format:check`, 239 testes do Vitest,
  `build` e os 21 testes E2E. O teste E2E de projetos passou a esperar o
  endereço do projeto, porque o título agora também aparece no cartão.
- Segunda rodada: títulos de seção com ícone (`SectionHeading`) nas telas
  de projeto, dataset, espaço de trabalho, modelo, relatório e comparação;
  Configurações sem abas, com perfil, idioma, senha e sessões em painéis.
  Mais textos montados em inglês foram traduzidos (subtítulo do relatório,
  rótulos "análise de dataset", dicas do histograma), e os eixos dos
  gráficos usam a vírgula decimal em português. Verificado: 239 testes do
  Vitest, `lint`, `typecheck`, `build` e os 21 testes E2E.

## Limite de pedidos do provedor de LLM (erro 429)

Com a chave gratuita do Gemini (5 pedidos por minuto), uma análise estourava
o limite: o provedor respondia 429 `RESOURCE_EXHAUSTED` e os passos ficavam
sem explicação escrita. Os resultados calculados não eram afetados.

- `LLM_REQUESTS_PER_MINUTE` (vazio = sem limite): as chamadas ao modelo
  esperam a vez numa janela de 60 segundos, no servidor inteiro
  (`app/analysis/pacing.py`). Com o Gemini gratuito, use 5.
- Uma recusa 429 é repetida até 2 vezes, depois do tempo que o provedor
  sugere (no máximo 60 s). Outros erros não são repetidos.
- Correção: a conferência de números das explicações de cada passo não
  recebia o idioma, então uma explicação em português com decimais
  (`19,15`) era descartada por engano.
- Verificado: 412 testes do backend (7 novos de ritmo e repetição, 1 de
  integração que falha sem a correção do idioma), `ruff` e `mypy` limpos.

## Movimento e interações no frontend

- Efeitos ao passar o ponteiro, feitos com CSS do navegador:
  - holofote que segue o ponteiro e acende a borda dos cartões;
  - cartões que sobem;
  - reflexo no botão principal;
  - sublinhado que cresce nos links;
  - traço de aba com mola;
  - linha de tabela com barra de destaque.
- O item ativo do menu lateral é uma pílula que desliza até a página atual.
- O logo se espalha ao passar o ponteiro.
- A troca de tema se abre num círculo a partir do botão (View Transitions API).
- As páginas internas entram em cascata (`app/(app)/template.tsx`).
- Menus, dicas e janelas abrem crescendo a partir de onde foram chamados.
- Com "reduzir movimento" ativado no sistema, tudo fica parado.
- Verificado: 239 testes do Vitest e 21 de ponta a ponta (com axe), lint e
  typecheck limpos, capturas nos temas escuro e claro. O teste de
  acessibilidade da visão geral passou a esperar o fim das animações.

## Simplificação do código para estudo

- Backend: nenhuma função passa mais de complexidade 10 (antes eram 6). As
  maiores foram divididas em passos com nome: `create_app`, `train_models`,
  `clustering`, `compare_groups`, `_run`, `_run_task`, `_check_step`,
  `_prepare` (previsão), `known_numbers`, `localize_result`, `template_plan`
  e `create_version`. O medidor de tokens foi para `analysis/meter.py`.
- Frontend: componentes grandes divididos (editor de limpeza, abas da análise,
  espaço de trabalho, histórico, visão geral, modelos, início de análise) e
  quatro peças repetidas viraram componentes únicos: `VersionSelect`,
  `TargetSelect`, `ProjectFilter` e `ShowMore`.
- Correção: o atalho Ctrl+Enter comparava a tecla com a tradução de "Enter";
  agora compara com o nome da tecla, com um teste em português.
- O guia ganhou a Parte 12, com perguntas de entrevista.
- Verificado: 412 testes do backend, `ruff` e `mypy` limpos; 240 testes do
  Vitest, lint e typecheck limpos; 21 testes de ponta a ponta. Para treino de
  modelos, agrupamento e testes estatísticos, a saída foi comparada antes e
  depois com os mesmos dados e é igual (no agrupamento, igual até a 8ª casa:
  o K-Means com várias threads varia no último dígito entre execuções).

## Guia de leitura do código simplificado

- `docs/aprendizado/guia-codigo-simplificado.md`: lê as funções principais
  (montagem da API, motor de análises, validação do plano, conferência de
  números, ferramentas, limpeza, previsão, agentes e componentes do front)
  com trechos copiados do código, exercícios e um roteiro de 7 dias.
- Verificado: trechos e números conferidos no código atual; o comando de
  teste sugerido no roteiro roda (11 testes).

## Novo visual: o campo de dados vivo (ADR-0023)

O visual do site foi refeito a partir do desenho aprovado no Figma. O backend
não mudou.

- **Fundo:** um canvas atrás do site desenha quadradinhos que são as linhas do
  dataset. Eles viram histograma, distribuição, linhas analisadas e dispersão,
  conforme a tela. Motor próprio em `src/components/field/`, sem biblioteca
  nova.
- **Abertura:** os quadradinhos montam o "D" do logo, com mínimo de 1,8 s; um
  clique ou uma tecla pula.
- **Menu:** saiu da lateral e foi para baixo, com um histograma na seção atual.
- **Visual:** paleta viridis, fontes Unbounded e Onest, botões e campos com a
  forma do "D". Geist e Bricolage saíram das dependências.
- **Análise:** ao terminar, o título da página vira o achado, montado com os
  fatos calculados pelo servidor.
- **Configurações:** ganhou "Movimento do fundo: ligado/desligado".
- Correções achadas pelos testes e capturas:
  - o contraste do texto nas faixas dos agentes não era medido pelo axe;
  - um erro de modelo que era só arredondamento (1,78e-15) aparecia no título;
  - a simulação de "reduzir movimento" nos testes não valia, porque o jsdom
    atual já traz o próprio `matchMedia`.
- Verificado: 313 testes do Vitest, 23 de ponta a ponta (2 novos) com axe no
  build de produção, lint, typecheck e formatação limpos. Capturas em
  computador, tablet e celular, nos temas escuro e claro.
- Pendente: medir a fluidez num celular de verdade.

## Demonstração pública grátis (ADR-0024)

Prepara o projeto para um link público sem custo: site na Vercel, API no Render
e banco no Neon. A instalação com Docker não muda: tudo o que é novo vem
desligado.

- **Arquivos:** com `STORAGE_BACKEND=database`, cada arquivo ganha uma cópia na
  tabela `stored_files` e volta sozinho quando o disco é apagado (migration
  0015).
- **Banco:** `DATABASE_URL` aceita o endereço como o Neon entrega e confere o
  certificado quando a conexão pede TLS.
- **Cadastro:** `REGISTRATION_CODE` pede um código de convite. Também vale no
  Docker.
- **Segurança:** com `ORIGIN_SECRET`, a API só responde ao site.
- **Telas:** campo de convite, aviso de demonstração e aviso de "acordando o
  servidor".
- **Publicação:** `render.yaml`, `frontend/vercel.json`,
  `backend/start-demo.sh` e o guia `docs/operations/demo.md`.
- Correções achadas pelos testes e medições:
  - com o aviso no alto da página, as telas de entrada davam erro de hidratação
    no React; hoje um teste cobre esse caso;
  - com duas pessoas ao mesmo tempo, a memória chegava a 502 de 512 MB. Limitar
    as contas a uma thread baixou o pico para 467 MB e deixou o treino mais
    rápido.
- Verificado:
  - 428 testes do backend; os 148 de integração rodaram também no modo da
    demonstração; `ruff`, `mypy` e migrations para a frente e para trás limpos;
  - 335 testes do Vitest e 26 de ponta a ponta, lint, typecheck, formatação e
    build limpos;
  - simulação de 512 MB e 0,1 de processador com a configuração do
    `render.yaml`: uma, duas e três pessoas, PDF, e a API religada com o disco
    vazio. Nenhum processo foi encerrado por memória, e `/health/live`
    respondeu em até 4,4 s (o Render espera 5 s);
  - site montado com o programa oficial da Vercel: a regra do `vercel.json` vem
    antes das rotas do Next.js, e o build para quando falta uma variável;
  - imagem Docker da API com o comando do Render, atrás de um imitador do
    repasse da Vercel: teste de fumaça e uso pelo navegador, com a API
    desligada no meio.
- Demonstração publicada na Vercel e no Render em 28/12/2026. O teste de fumaça
  passou no endereço real, e o cabeçalho secreto funciona: a API responde pelo
  site (200) e recusa o acesso direto (403).
- Pendente, só dá para conferir no ar com uma conta: o IP do visitante, o tempo
  para acordar e os textos da IA com a chave de verdade.

## Textos em inglês na versão em português

- **Tamanho do efeito:** mostra "desprezível", "pequeno", "médio" ou "grande",
  na tela e no PDF. A tradução vale só nesse campo, porque "small" e "large"
  também podem ser dados da pessoa.
- **Gráficos:** meses, ordem das datas e balão das caixas em português.
- **Plano:** o texto lido pelos leitores de tela usa o plural certo ("depois dos
  passos 2, 3").
- O teste de cancelar uma análise dependia da velocidade da máquina: às vezes o
  último passo já tinha começado quando o clique chegava. Com um arquivo maior,
  sobra tempo, e ele passou 6 vezes em 6.
- **Dados da pessoa traduzidos por engano:** uma categoria "Yes" ou "medium"
  aparecia como "Sim" ou "média" em três lugares: na maior média por grupo, no
  gráfico de caixas e na tabela cruzada. Agora só muda o que a ferramenta
  escreveu, e um teste usa categorias iguais a palavras do catálogo.
- **Títulos no singular:** "A única coluna testada não parece normal", "1 célula
  vazia", "1 linha incomum".
- **Números muito pequenos** usam vírgula em português (6,65e-162).
- Verificado: 433 testes do backend, 339 do Vitest e 26 de ponta a ponta;
  análises, balão e PDF lidos no site em português.
