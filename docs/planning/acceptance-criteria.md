# Critérios de aceitação detalhados

Cada critério da seção 23 da especificação foi transformado em condições
verificáveis e no teste que as comprova. "Verificado por" indica o nível de
teste que deve existir antes de o critério ser marcado como atendido.

Legenda: **U** unitário · **I** integração (PostgreSQL/Redis reais) ·
**A** API (httpx) · **E** E2E (Playwright) · **M** verificação manual documentada.

| # | Critério | Condições verificáveis | Verificado por |
|---|---|---|---|
| 1 | Criar conta e autenticar | Cadastro com e-mail único (case-insensitive) e senha com política mínima; login define cookies `httpOnly`; `/auth/me` retorna o usuário; refresh rotaciona e reuso revoga a família; logout invalida a sessão; senha nunca aparece em logs nem respostas. | U, I, A, E |
| 2 | Criar projetos | CRUD completo; nome único por usuário; exclusão lógica some das listas; usuário B recebe 404 nos projetos de A. | I, A, E |
| 3 | Upload de datasets | CSV, XLSX, Parquet e JSON aceitos; extensão inválida, assinatura incoerente, `.xlsm`, arquivo vazio e acima do limite rejeitados com erro claro; original preservado byte a byte (checksum). | U, A, E |
| 4 | Interpretar arquivos | Worker gera versão 1 em Parquet; `row_count`, `column_count` e tipos batem com pandas nos fixtures; erros de parse resultam em `status=failed` com mensagem. | U, I |
| 5 | Data Engineer real | Nulos, duplicatas e inconsistências de tipo detectados exatamente nos fixtures construídos; limpeza cria versão N+1 com metadados e não altera a anterior. | U, I |
| 6 | Data Analyst real | Estatísticas descritivas e correlações iguais às de pandas/scipy (tolerância 1e-9); tendência detectada em série construída. | U |
| 7 | Orchestrator delega | Plano válido gera tarefas com dependências corretas; plano com ferramenta de outro agente, ciclo ou coluna inexistente é rejeitado; replanejamento único. | U (FakeLlm), I |
| 8 | Resultados estruturados | Toda saída de agente valida contra o schema; `upstream` contém apenas referências; resultados persistidos e ligados à execução. | U, I |
| 9 | Statistician | Testes t, χ², ANOVA, normalidade e IC conferidos com scipy/statsmodels; pressupostos verificados e violações reportadas; tamanho de efeito presente. | U |
| 10 | Anomaly Agent | Outliers injetados em posições conhecidas são encontrados; severidade atribuída; observações extremas distinguidas de anomalias. | U |
| 11 | ML Engineer | Regressão, classificação e clusterização treinam com pipeline sem vazamento (pré-processamento ajustado só no treino); métricas calculadas no conjunto de teste; baseline comparado; split temporal para séries. | U, I |
| 12 | Visualization | 8 tipos de gráfico geram JSON Plotly válido a partir de resultados; nenhum dado do gráfico vem do LLM. | U, E |
| 13 | Report | 12 seções presentes; números do texto do LLM existem nos resultados (verificador de fundamentação); PDF e CSV exportados. | U, I, E |
| 14 | Acompanhar execuções | Eventos SSE chegam na ordem; reconexão com `Last-Event-ID` não perde nem duplica eventos; timeline reconstruída após recarregar a página. | I, E |
| 15 | Histórico persistido | Análises, tarefas, execuções, eventos e resultados sobrevivem a reinício de api e worker. | I, M |
| 16 | Consultar resultados depois | Página de resultados de análise antiga carrega todas as abas a partir do banco. | A, E |
| 17 | Isolamento entre usuários | Teste parametrizado cobre **todos** os endpoints com recurso de outro usuário → 404; ferramenta rejeita `dataset_version_id` de outro escopo. | A, U |
| 18 | Testes principais passam | CI verde em `develop` e `main`: lint, tipos, unitários, integração, API, Vitest, build, E2E principal. | CI |
| 19 | Funciona com Docker | `docker compose up` em máquina limpa sobe todos os serviços saudáveis; migrations aplicadas; fluxo E2E passa contra a stack. | CI, M |
| 20 | Documentação suficiente | Outra pessoa configura o projeto apenas com o README, sem ajuda. | M |

## Critérios transversais (todas as fases)

- Toda tela implementa loading, empty, success, error e disabled.
- Nenhum valor exibido é fixo ou fictício; estados vazios no lugar.
- Nenhum segredo no repositório (verificado por *secret scanning* no CI).
- Toda ação destrutiva pede confirmação e gera `audit_logs`.
- Limites operacionais configuráveis por ambiente, com padrão documentado.
- Uma fase só é declarada concluída com os testes executados e seus
  resultados registrados em `DEVELOPMENT_HISTORY.md`.
