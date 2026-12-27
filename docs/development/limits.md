# Limites operacionais

Revisados na Fase 7 (ADR-0019, item 7.2). Os limites da primeira tabela são
**configuráveis** por variável de ambiente (`backend/app/core/config.py`,
exemplos em `.env.example`). Os da segunda são constantes do código: mudam o
formato dos resultados, não a proteção do servidor, por isso não viram
variável.

## 1. Configuráveis

### Rate limiting (Redis)

Ao passar do limite, a API responde **429** `rate_limited`, com o cabeçalho
`Retry-After` e uma mensagem dizendo quanto esperar ("Try again in 12
minutes."). A interface mostra essa mensagem. Se o Redis cair, os limites
deixam de valer e o log registra `rate_limit_unavailable` (ADR-0004): uma
falha do cache não pode impedir todo mundo de usar o sistema.

| Variável                            | Padrão | Conta por                 | Onde                                           | Por quê                                                                                             |
| ----------------------------------- | ------ | ------------------------- | ---------------------------------------------- | --------------------------------------------------------------------------------------------------- |
| `RATE_LIMIT_AUTH_PER_MINUTE`        | 10     | IP                        | cadastro, login, refresh, recuperação de senha | Força bruta em senhas.                                                                              |
| `RATE_LIMIT_UPLOADS_PER_HOUR`       | 30     | usuário                   | upload de dataset                              | Cada upload grava até 200 MB e é processado.                                                        |
| `RATE_LIMIT_ANALYSES_PER_HOUR`      | 30     | usuário                   | criar análise, mensagem de conversa, limpeza   | Cada análise usa CPU e, com LLM, tokens pagos.                                                      |
| `RATE_LIMIT_PREDICTIONS_PER_MINUTE` | 60     | usuário                   | previsão de uma linha e de arquivo             | Carrega o modelo e calcula.                                                                         |
| `RATE_LIMIT_EXPORTS_PER_MINUTE`     | 30     | usuário                   | download de PDF e CSV                          | Gerar PDF leva cerca de 1 s de CPU.                                                                 |
| `RATE_LIMIT_API_PER_MINUTE`         | 600    | usuário (ou IP sem login) | todas as rotas `/api/v1`                       | Proteção geral contra abuso. A tela de uma análise em andamento faz cerca de 30 pedidos por minuto. |

### Arquivos e dados

| Variável                                   | Padrão            | Por quê                                          |
| ------------------------------------------ | ----------------- | ------------------------------------------------ |
| `UPLOAD_MAX_BYTES`                         | 200 MB            | Tamanho do arquivo enviado.                      |
| `XLSX_MAX_UNPACKED_BYTES`                  | 1 GB              | Um `.xlsx` é um zip; protege contra "bomba zip". |
| `DATASET_MAX_ROWS` / `DATASET_MAX_COLUMNS` | 5 000 000 / 1 000 | Tamanho máximo de uma tabela lida.               |
| `PREDICT_MAX_BYTES` / `PREDICT_MAX_ROWS`   | 5 MB / 10 000     | Arquivo de previsão em lote.                     |
| `DATASET_MAX_VERSIONS`                     | 20                | Versões por dataset; cada uma é um Parquet.      |
| `CLEANING_MAX_OPERATIONS`                  | 20 (máx. 100)     | Passos numa limpeza (ADR-0020).                  |
| `STORAGE_MAX_TOTAL_BYTES`                  | 700 MB            | Só com `STORAGE_BACKEND=database` (ADR-0024).    |

Quando o total de arquivos no banco chega ao limite, o envio responde **507**
`storage_full`. Um modelo que não coube não derruba o treino: o resultado
aparece com o aviso de que o modelo não foi guardado.

### Modelo de linguagem

| Variável                      | Padrão  | Por quê                                                                                                       |
| ----------------------------- | ------- | ------------------------------------------------------------------------------------------------------------- |
| `LLM_MAX_TOKENS_PER_ANALYSIS` | 200 000 | Orçamento de tokens de uma análise. Ao acabar, o resto roda sem LLM. Só conta tokens que o provedor informou. |
| `LLM_REQUESTS_PER_MINUTE`     | vazio   | Pedidos ao modelo por minuto, no servidor inteiro. Acima disso as chamadas esperam a vez. Use 5 no plano gratuito do Gemini. Uma recusa 429 é repetida até 2 vezes, após o tempo que o provedor indicar (no máximo 60 s). |
| `LLM_PRICES`                  | `{}`    | Preço por modelo (dólares por milhão de tokens) para o custo estimado.                                        |

### Ferramentas pesadas (processo filho, ADR-0016)

| Variável                     | Padrão  | Por quê                                                     |
| ---------------------------- | ------- | ----------------------------------------------------------- |
| `HEAVY_TOOL_MEMORY_MB`       | 2 048   | Memória do processo que treina modelos e detecta anomalias. |
| `HEAVY_TOOL_TIMEOUT_SECONDS` | 300     | Tempo máximo de uma tarefa pesada.                          |
| `HEAVY_TOOL_MAX_ROWS`        | 100 000 | Acima disso usa uma amostra aleatória, e o resultado avisa. |

### Sessões e senhas

| Variável                     | Padrão  | Por quê                                  |
| ---------------------------- | ------- | ---------------------------------------- |
| `ACCESS_TOKEN_TTL_SECONDS`   | 15 min  | Token curto: se vazar, vale pouco tempo. |
| `REFRESH_TOKEN_TTL_SECONDS`  | 30 dias | Quanto tempo a pessoa fica conectada.    |
| `PASSWORD_RESET_TTL_SECONDS` | 1 h     | Validade do link de recuperação.         |
| `PASSWORD_MIN_LENGTH`        | 10      | Política mínima de senha.                |

### Eventos ao vivo (SSE, ADR-0017)

| Variável                | Padrão | Por quê                                                        |
| ----------------------- | ------ | -------------------------------------------------------------- |
| `SSE_POLL_SECONDS`      | 1      | Frequência com que a conexão aberta consulta o banco.          |
| `SSE_HEARTBEAT_SECONDS` | 15     | Mantém a conexão viva em proxies.                              |
| `SSE_MAX_SECONDS`       | 1 800  | Duração máxima de uma conexão (o navegador reconecta sozinho). |

### Retenção

Depois do prazo, os dados são apagados **de vez** (banco e arquivos).

| Variável                      | Padrão | O que apaga                                                                 |
| ----------------------------- | ------ | --------------------------------------------------------------------------- |
| `RETENTION_DAYS_DELETED`      | 30     | Projetos, datasets e modelos excluídos, contados da exclusão.               |
| `RETENTION_DAYS_EVENTS`       | 90     | Eventos da linha do tempo, contados do fim da análise. Os resultados ficam. |
| `RETENTION_DAYS_SESSIONS`     | 30     | Sessões vencidas ou encerradas.                                             |
| `RETENTION_DAYS_RESET_TOKENS` | 7      | Links de recuperação de senha vencidos.                                     |
| `RETENTION_DAYS_AUDIT`        | 365    | Registros de auditoria.                                                     |
| `RETENTION_INTERVAL_HOURS`    | 24     | Frequência da limpeza dentro da API; `0` desliga.                           |

## 2. Constantes do código

| Constante                                        | Valor         | Onde                                 | Por quê                                                |
| ------------------------------------------------ | ------------- | ------------------------------------ | ------------------------------------------------------ |
| `MAX_TASKS`                                      | 12            | `app/analysis/plan.py`               | Tamanho máximo de um plano de análise.                 |
| `LLM_TIMEOUT_SECONDS`                            | 90            | `app/analysis/agents.py`             | Tempo máximo de uma chamada ao LLM.                    |
| `MAX_TABLE_ROWS`                                 | 30            | idem                                 | Linhas de cada tabela enviadas ao LLM (custo).         |
| `MAX_INTERPRETATION_CHARS` / `MAX_SUMMARY_CHARS` | 1 500 / 2 500 | `agents.py`, `report.py`             | Tamanho dos textos do LLM guardados.                   |
| `MAX_COLUMNS`                                    | 20            | ferramentas em `app/analysis/tools/` | Colunas por tabela de resultado, para caber na tela.   |
| `MAX_PDF_ROWS`                                   | 50            | `app/reports/pdf.py`                 | Linhas por tabela no PDF; a tabela inteira sai no CSV. |
| `MAX_PAGE`                                       | 200           | `app/api/v1/analyses.py`             | Maior página das listas.                               |

## 3. Previstos na arquitetura e ainda não implementados

A tabela da seção 6 da visão de arquitetura listava estes limites antes de o
código existir. Eles **não existem** hoje. O motivo de cada um:

| Variável prevista                                    | Situação                                                                                                                                    |
| ---------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------- |
| `ANALYSIS_TIMEOUT_SECONDS`, `TASK_TIMEOUT_SECONDS`   | Não há tempo máximo da análise inteira; as tarefas pesadas têm `HEAVY_TOOL_TIMEOUT_SECONDS` e as chamadas ao LLM têm `LLM_TIMEOUT_SECONDS`. |
| `TASK_MAX_RETRIES`                                   | Uma tarefa que falha não é repetida: as ferramentas são determinísticas, e repetir daria o mesmo erro.                                      |
| `ANALYSIS_MAX_AGENTS`, `ANALYSIS_MAX_PARALLEL_TASKS` | As tarefas rodam uma de cada vez (ADR-0015).                                                                                                |
| `TOOL_MAX_MEMORY_MB`, `TOOL_MAX_CPU_SECONDS`         | Implementados com os nomes `HEAVY_TOOL_MEMORY_MB` e `HEAVY_TOOL_TIMEOUT_SECONDS`.                                                           |
| `WORKER_CONCURRENCY`                                 | Não há worker separado (ADR-0014).                                                                                                          |

A demonstração grátis usa valores menores, para caber em 512 MB: estão no
[`render.yaml`](../../render.yaml), com o motivo de cada um na
[ADR-0024](../decisions/0024-free-public-demo.md).

Quanto de memória e de tempo esses limites significam na prática está medido em
[`performance.md`](performance.md).
