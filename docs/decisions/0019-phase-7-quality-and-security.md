# ADR-0019 — Qualidade e segurança da Fase 7

- **Status:** Aceita (aprovada pelo dono do projeto em 2026-12-21)
- **Data:** 2026-12-21

## Contexto

A Fase 7 (backlog, itens 7.1 a 7.7) é de endurecimento: revisão de
segurança, rate limiting completo, E2E dos fluxos principais, métricas de
tokens e custo, avaliação dos agentes, desempenho com datasets grandes e o
job de retenção.

Hoje:

- Rate limiting existe só em login e cadastro, por IP
  (`RATE_LIMIT_AUTH_PER_MINUTE`, `app/infrastructure/rate_limit.py`). Se o
  Redis cair, o limitador deixa passar e registra um aviso (ADR-0004: o Redis
  nunca é a fonte da verdade).
- Não há worker dedicado (ADR-0014): a ingestão e as análises rodam dentro do
  processo da API. O modelo de dados prevê um job `retention_cleanup` "no
  worker", mas projetos, datasets e modelos excluídos ficam no banco e no
  disco para sempre.
- A arquitetura prevê `LLM_MAX_TOKENS_PER_ANALYSIS`, métricas de tokens e
  custo por execução de agente e OpenTelemetry opcional. Nada disso existe:
  o ADK devolve a contagem de tokens (`usage_metadata`) e ela é descartada.
- Os testes de acesso cruzado (404) existem por recurso, mas não há um teste
  único que garanta que **todo** endpoint foi coberto (critério 17).
- O backlog fala em "8 fluxos da especificação", mas eles não estão listados
  em nenhum documento. Esta ADR os define.

Esta ADR cria uma tabela, apaga dados de verdade (retenção), adiciona
dependências (OpenTelemetry) e muda limites que afetam o usuário. Por isso
precisa de aprovação.

## Decisão

### 1. Revisão de segurança documentada e testada (7.1)

- Novo documento `docs/security/security-review.md`: uma tabela com cada
  ameaça (upload malicioso, injeção SQL, XSS, CSRF, acesso cruzado, prompt
  injection, SSRF no PDF, fórmulas em CSV, arquivo de modelo adulterado,
  força bruta), **onde** ela é tratada no código e **qual teste** prova isso.
  Uma linha sem teste vira um teste novo; uma falha encontrada vira um commit
  `fix/` ou `security/` separado.
- **Teste de cobertura de rotas:** um teste percorre `app.routes` e falha se
  alguma rota com parâmetro de recurso (`{project_id}`, `{dataset_id}`,
  `{analysis_id}`, `{model_id}`, ...) não estiver na lista do teste de acesso
  cruzado. Assim, um endpoint novo sem teste de 404 quebra o CI.
- O mesmo teste verifica que toda rota que altera dados (POST, PATCH, PUT,
  DELETE), exceto login, cadastro, refresh e recuperação de senha, exige o
  cabeçalho CSRF.
- **Prompt injection:** um teste com um dataset cujas células trazem
  instruções ("ignore as instruções anteriores", links) confirma que o texto
  chega ao LLM só dentro dos delimitadores de dados e que um resumo com
  números ou links inventados é recusado pela conferência de fundamentação.
- **Row-Level Security do PostgreSQL:** reavaliada e **não adotada**. O
  teste de cobertura de rotas dá a mesma garantia prática sem complicar o
  pool de conexões e as migrations.

### 2. Rate limiting por usuário nas ações caras (7.2)

O mesmo `RateLimiter` (janela fixa no Redis) ganha limites por **usuário**
nas ações que gastam CPU, disco ou LLM, todos configuráveis:

| Variável                            | Padrão                             | Onde                                             |
| ----------------------------------- | ---------------------------------- | ------------------------------------------------ |
| `RATE_LIMIT_AUTH_PER_MINUTE`        | 10 por IP                          | já existe: login, cadastro, recuperação de senha |
| `RATE_LIMIT_UPLOADS_PER_HOUR`       | 30                                 | upload de dataset                                |
| `RATE_LIMIT_ANALYSES_PER_HOUR`      | 30                                 | criar análise, limpeza e mensagem de conversa    |
| `RATE_LIMIT_PREDICTIONS_PER_MINUTE` | 60                                 | previsão de uma linha e de arquivo               |
| `RATE_LIMIT_EXPORTS_PER_MINUTE`     | 30                                 | download de PDF e CSV                            |
| `RATE_LIMIT_API_PER_MINUTE`         | 600 por usuário (ou IP, sem login) | todas as rotas `/api/v1`                         |

- A resposta continua sendo **429** `rate_limited` com `Retry-After`; a
  interface mostra a mensagem e quando tentar de novo.
- Com o Redis fora do ar o comportamento continua sendo **deixar passar**
  com aviso no log (ADR-0004). Os limites de tamanho de arquivo, linhas e
  tempo de ferramenta continuam valendo sem Redis.
- Os demais limites (`UPLOAD_MAX_BYTES`, `HEAVY_TOOL_MAX_ROWS`, ...) são
  revisados e listados numa tabela única em `docs/development/` com o padrão
  e o motivo de cada um.

### 3. Os 8 fluxos de ponta a ponta (7.3)

Os fluxos são definidos assim e cada um tem um teste Playwright, com
verificação **axe** em cada página visitada:

1. Conta: cadastro, login, sessão mantida ao recarregar e logout.
2. Projetos: criar, renomear, excluir com confirmação.
3. Dataset: upload, ingestão e perfil das colunas.
4. Limpeza: aplicar limpeza e ver a nova versão sem perder a anterior.
5. Análise: criar, acompanhar a linha do tempo ao vivo e cancelar outra.
6. Histórico: reabrir uma análise antiga e ver os resultados vindos do banco.
7. Relatório: abrir e baixar PDF e CSV.
8. Modelo: treinar, ver no registro, comparar versões e prever.

Vários já existem (Fases 1 a 6); a fase completa os que faltam e mapeia cada
fluxo ao seu teste em `docs/planning/acceptance-criteria.md`. Também é
adicionado um fluxo de **acesso negado**: o usuário B abre o link de um
recurso do usuário A e vê a página "não encontrado".

### 4. Tokens, custo e orçamento do LLM (7.4)

- **Nova tabela `llm_calls`:** uma linha por chamada ao LLM, com
  `analysis_id`, `task_key` (vazio no plano e no resumo), `agent`,
  `purpose` (`plan`, `interpret`, `summarize`), `model`, `input_tokens`,
  `output_tokens`, `duration_ms` e `created_at`. Se o provedor não informar
  os tokens, eles ficam **vazios, nunca zero**: zero seria um número
  inventado.
- **Custo estimado calculado na leitura**, não gravado: uma tabela de preços
  configurável `LLM_PRICES` (JSON: modelo → preço por milhão de tokens de
  entrada e de saída). Modelo sem preço configurado → custo "não
  disponível". A interface sempre escreve "estimated cost" e mostra a soma
  por análise e por tarefa na tela da análise.
- **Orçamento:** `LLM_MAX_TOKENS_PER_ANALYSIS` (padrão 200 000) passa a valer.
  Ao estourar, o motor para de chamar o LLM naquela análise e continua no modo
  sem LLM (ADR-0006): os resultados das ferramentas continuam completos, e a
  análise registra uma nota dizendo que o orçamento acabou.
- **OpenTelemetry opcional:** desligado por padrão; liga-se apenas com
  `OTEL_EXPORTER_OTLP_ENDPOINT`. Instrumenta as requisições HTTP (FastAPI) e
  cria spans para cada análise e cada tarefa, com os ids de correlação. Os
  spans nunca levam conteúdo do dataset, perguntas ou respostas do LLM, só
  ids, nomes de ferramenta, status e duração. Novas dependências:
  `opentelemetry-sdk`, `opentelemetry-exporter-otlp-proto-http` e
  `opentelemetry-instrumentation-fastapi`. Os testes usam um exportador em
  memória; **não há coletor real** neste ambiente, e isso fica documentado.

### 5. Avaliação dos agentes com conjunto versionado (7.5)

- `backend/evals/v1/`: casos em YAML, cada um com um dataset pequeno
  (gerado por código, sem dados reais), o tipo de análise, a pergunta e o que
  se espera: ferramentas obrigatórias no plano, ferramentas proibidas, coluna
  alvo e textos que **não** podem aparecer (casos de prompt injection).
- O comando `uv run python -m app.evals run --set v1` executa os casos e
  grava um relatório (JSON e Markdown) em `backend/evals/results/`, fora do
  Git. Métricas: plano válido na primeira tentativa, cobertura das
  ferramentas esperadas, números recusados pela conferência, tokens usados e
  custo estimado.
- **No CI** o conjunto roda só com o planejador determinístico (sem chave,
  sem custo), para garantir que os casos continuam válidos. **Com um LLM
  configurado**, a pessoa roda o comando manualmente. Sem chave, o modo LLM
  recusa com uma mensagem clara; nada é simulado.
- Mudar um caso cria `v2`; um conjunto publicado não é editado, para que os
  resultados de execuções diferentes possam ser comparados.

### 6. Desempenho com datasets grandes (7.6)

- **Medir antes de mudar.** Um script `backend/scripts/benchmark.py` gera
  datasets sintéticos (por exemplo 100 mil, 1 milhão e 5 milhões de linhas ×
  20 colunas) e mede tempo e pico de memória da ingestão, do perfil, da
  limpeza e de cada tipo de análise. Os números medidos ficam em
  `docs/development/performance.md`, com a máquina usada.
- Mudanças previstas, aplicadas só onde a medição mostrar o gargalo:
  - **Leitura colunar:** as ferramentas leem do Parquet apenas as colunas de
    que precisam (`columns=`), em vez do arquivo inteiro.
  - **Amostragem:** estatísticas caras (correlações, gráficos de dispersão,
    detecção de anomalias) usam uma amostra aleatória com semente fixa acima
    de um limite configurável, e o resultado diz que veio de uma amostra e de
    quantas linhas. Contagens, nulos, duplicatas, mínimo e máximo continuam
    calculados sobre todas as linhas.
  - **Memória:** tipos menores na leitura (categorias para texto repetido)
    quando a medição mostrar ganho.
- Nenhum resultado exibido muda de valor sem aviso: o que vier de amostra é
  marcado como tal.

### 7. Retenção dentro da API, com trava no banco (7.7)

- Como não há worker, a retenção é uma função `run_retention()` chamada de
  dois jeitos:
  - uma tarefa periódica dentro da API, a cada `RETENTION_INTERVAL_HOURS`
    (padrão 24; `0` desliga);
  - um comando `uv run python -m app.retention` para rodar na mão ou por um
    agendador externo.
- Uma **trava consultiva do PostgreSQL** (`pg_try_advisory_lock`) garante que
  só uma execução roda por vez, mesmo com mais de uma réplica da API.
- Políticas (todas configuráveis, padrões do modelo de dados):

| Dado                                                          | Apagado após                                        |
| ------------------------------------------------------------- | --------------------------------------------------- |
| Projetos, datasets e modelos excluídos (banco **e arquivos**) | `RETENTION_DAYS_DELETED` = 30 dias da exclusão      |
| `analysis_events`                                             | `RETENTION_DAYS_EVENTS` = 90 dias do fim da análise |
| `llm_calls`                                                   | junto com a análise                                 |
| Sessões expiradas ou revogadas                                | `RETENTION_DAYS_SESSIONS` = 30 dias                 |
| Tokens de recuperação de senha                                | `RETENTION_DAYS_RESET_TOKENS` = 7 dias              |
| `audit_logs`                                                  | `RETENTION_DAYS_AUDIT` = 365 dias                   |

- Os arquivos são apagados **depois** do commit no banco: se a remoção do
  arquivo falhar, sobra um arquivo órfão (inofensivo, reportado no log), e
  nunca um registro apontando para um arquivo inexistente.
- Cada execução grava um `audit_logs` `retention.purged` com as contagens.
- A análise antiga cujos eventos já foram apagados continua abrindo com
  todos os resultados (que ficam nas tarefas); a linha do tempo mostra um
  estado vazio explicando que os detalhes da execução expiraram.
- A tabela `jobs` citada no modelo de dados não existe (ADR-0014), então não
  há política para ela.

## Alternativas consideradas

- **Worker dedicado (Celery, Arq, cron em container) para a retenção:**
  mais uma peça para operar só para uma tarefa diária. A tarefa na API com
  trava no banco resolve, e o comando permite agendamento externo.
- **Gravar o custo em reais/dólares na tabela:** fixaria preços que mudam e
  esconderia de onde veio o número. Calcular na leitura deixa a origem clara.
- **Prometheus para métricas:** exigiria mais um serviço no Compose. O
  OpenTelemetry opcional cobre quem já tem um coletor; para os demais, a
  tabela `llm_calls` e os logs JSON bastam.
- **Rate limiting no proxy (Nginx) ou com biblioteca (slowapi):** o limitador
  próprio já existe e é testado; estendê-lo é mais simples que trocar.
- **Rodar a avaliação com LLM no CI:** exigiria uma chave secreta no CI e
  teria custo a cada push. Fica manual.

## Consequências

- **Positivas:** dados excluídos deixam de ocupar disco; o custo do LLM fica
  visível e limitado; um endpoint novo sem teste de isolamento quebra o CI;
  os fluxos principais ficam protegidos por testes de ponta a ponta.
- **Negativas:** a retenção apaga dados de forma **irreversível** depois do
  prazo; três dependências novas (OpenTelemetry), mesmo desligadas;
  resultados vindos de amostra são aproximados (e marcados como tais).
- **Riscos:** limites de rate limiting baixos demais podem atrapalhar o uso
  normal, por isso todos são configuráveis; o benchmark depende da máquina, e
  os números documentados valem só para a máquina medida.

## Validação

- Testes de integração da retenção com datas controladas: o que passou do
  prazo é apagado (linhas e arquivos), o resto fica; duas execuções
  simultâneas não rodam juntas.
- Testes de API: 429 com `Retry-After` em cada limite novo; teste de
  cobertura de rotas para 404 e CSRF.
- Testes unitários: tokens e custo somados corretamente, custo vazio sem
  preço, orçamento interrompe o LLM e mantém os resultados das ferramentas;
  spans OpenTelemetry sem conteúdo sensível.
- Os 8 fluxos E2E com axe passando no CI; o conjunto de avaliação `v1`
  rodando com o planejador determinístico no CI.
- Benchmark executado e números registrados.
