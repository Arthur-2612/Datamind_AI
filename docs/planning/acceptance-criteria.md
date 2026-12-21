# Critérios de aceitação detalhados

Cada critério da seção 23 da especificação foi transformado em condições
verificáveis e no teste que as comprova. "Verificado por" indica o nível de
teste que deve existir antes de o critério ser marcado como atendido.

Legenda: **U** unitário · **I** integração (PostgreSQL/Redis reais) ·
**A** API (httpx) · **E** E2E (Playwright) · **M** verificação manual documentada.

| #   | Critério                    | Condições verificáveis                                                                                                                                                                                                                                    | Verificado por |
| --- | --------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------- |
| 1   | Criar conta e autenticar    | Cadastro com e-mail único (case-insensitive) e senha com política mínima; login define cookies `httpOnly`; `/auth/me` retorna o usuário; refresh rotaciona e reuso revoga a família; logout invalida a sessão; senha nunca aparece em logs nem respostas. | U, I, A, E     |
| 2   | Criar projetos              | CRUD completo; nome único por usuário; exclusão lógica some das listas; usuário B recebe 404 nos projetos de A.                                                                                                                                           | I, A, E        |
| 3   | Upload de datasets          | CSV, XLSX, Parquet e JSON aceitos; extensão inválida, assinatura incoerente, `.xlsm`, arquivo vazio e acima do limite rejeitados com erro claro; original preservado byte a byte (checksum).                                                              | U, A, E        |
| 4   | Interpretar arquivos        | Worker gera versão 1 em Parquet; `row_count`, `column_count` e tipos batem com pandas nos fixtures; erros de parse resultam em `status=failed` com mensagem.                                                                                              | U, I           |
| 5   | Data Engineer real          | Nulos, duplicatas e inconsistências de tipo detectados exatamente nos fixtures construídos; limpeza cria versão N+1 com metadados e não altera a anterior.                                                                                                | U, I           |
| 6   | Data Analyst real           | Estatísticas descritivas e correlações iguais às de pandas/scipy (tolerância 1e-9); tendência detectada em série construída.                                                                                                                              | U              |
| 7   | Orchestrator delega         | Plano válido gera tarefas com dependências corretas; plano com ferramenta de outro agente, ciclo ou coluna inexistente é rejeitado; replanejamento único.                                                                                                 | U (FakeLlm), I |
| 8   | Resultados estruturados     | Toda saída de agente valida contra o schema; `upstream` contém apenas referências; resultados persistidos e ligados à execução.                                                                                                                           | U, I           |
| 9   | Statistician                | Testes t, χ², ANOVA, normalidade e IC conferidos com scipy/statsmodels; pressupostos verificados e violações reportadas; tamanho de efeito presente.                                                                                                      | U              |
| 10  | Anomaly Agent               | Outliers injetados em posições conhecidas são encontrados; severidade atribuída; observações extremas distinguidas de anomalias.                                                                                                                          | U              |
| 11  | ML Engineer                 | Regressão, classificação e clusterização treinam com pipeline sem vazamento (pré-processamento ajustado só no treino); métricas calculadas no conjunto de teste; baseline comparado; split temporal para séries.                                          | U, I           |
| 12  | Visualization               | 8 tipos de gráfico geram JSON Plotly válido a partir de resultados; nenhum dado do gráfico vem do LLM.                                                                                                                                                    | U, E           |
| 13  | Report                      | 12 seções presentes; números do texto do LLM existem nos resultados (verificador de fundamentação); PDF e CSV exportados.                                                                                                                                 | U, I, E        |
| 14  | Acompanhar execuções        | Eventos SSE chegam na ordem; reconexão com `Last-Event-ID` não perde nem duplica eventos; timeline reconstruída após recarregar a página.                                                                                                                 | I, E           |
| 15  | Histórico persistido        | Análises, tarefas, execuções, eventos e resultados sobrevivem a reinício de api e worker.                                                                                                                                                                 | I, M           |
| 16  | Consultar resultados depois | Página de resultados de análise antiga carrega todas as abas a partir do banco.                                                                                                                                                                           | A, E           |
| 17  | Isolamento entre usuários   | Teste parametrizado cobre **todos** os endpoints com recurso de outro usuário → 404; ferramenta rejeita `dataset_version_id` de outro escopo.                                                                                                             | A, U           |
| 18  | Testes principais passam    | CI verde em `develop` e `main`: lint, tipos, unitários, integração, API, Vitest, build, E2E principal.                                                                                                                                                    | CI             |
| 19  | Funciona com Docker         | `docker compose up` em máquina limpa sobe todos os serviços saudáveis; migrations aplicadas; fluxo E2E passa contra a stack.                                                                                                                              | CI, M          |
| 20  | Documentação suficiente     | Outra pessoa configura o projeto apenas com o README, sem ajuda.                                                                                                                                                                                          | M              |

## Os 8 fluxos de ponta a ponta (ADR-0019, item 7.3)

Cada fluxo tem um teste Playwright em `frontend/e2e/`, que roda contra a stack
real (FastAPI, PostgreSQL e Redis) e confere as páginas visitadas com o axe
(WCAG A/AA).

| #   | Fluxo                                                                     | Teste                                   | Situação                                                                                        |
| --- | ------------------------------------------------------------------------- | --------------------------------------- | ----------------------------------------------------------------------------------------------- |
| 1   | Conta: cadastro, login, sessão mantida ao recarregar e logout             | `auth.spec.ts`                          | coberto                                                                                         |
| 2   | Projetos: criar, renomear, excluir com confirmação                        | `projects.spec.ts`                      | coberto                                                                                         |
| 3   | Dataset: upload, ingestão e perfil das colunas                            | `datasets.spec.ts`                      | coberto                                                                                         |
| 4   | Limpeza: aplicar limpeza e ver a nova versão sem perder a anterior        | nenhum                                  | **não existe**: a limpeza de dados (versão N+1 do dataset) não foi implementada em nenhuma fase |
| 5   | Análise: criar, acompanhar a linha do tempo ao vivo e cancelar outra      | `analyses.spec.ts`, `workspace.spec.ts` | coberto                                                                                         |
| 6   | Histórico: reabrir uma análise antiga e ver os resultados vindos do banco | `history.spec.ts`                       | coberto                                                                                         |
| 7   | Relatório: abrir e baixar PDF e CSV                                       | `reports.spec.ts`                       | coberto                                                                                         |
| 8   | Modelo: treinar, ver no registro, comparar versões e prever               | `models.spec.ts`                        | coberto                                                                                         |

Além dos fluxos:

- **Isolamento**: em `projects.spec.ts`, outra pessoa abre o link de um projeto
  que não é dela e vê "Project not found", sem o nome do projeto. A cobertura
  completa de rotas (404 e CSRF) fica no teste de API
  `backend/tests/integration/test_access_coverage.py`.
- **CSP**: o teste de análise exploratória falha se o navegador registrar no
  console algum bloqueio da Content-Security-Policy enquanto desenha os
  gráficos.

## Critérios transversais (todas as fases)

- Toda tela implementa loading, empty, success, error e disabled.
- Nenhum valor exibido é fixo ou fictício; estados vazios no lugar.
- Nenhum segredo no repositório (verificado por _secret scanning_ no CI).
- Toda ação destrutiva pede confirmação e gera `audit_logs`.
- Limites operacionais configuráveis por ambiente, com padrão documentado.
- Uma fase só é declarada concluída com os testes executados e seus
  resultados registrados em `DEVELOPMENT_HISTORY.md`.
