# Variáveis do `.env`

O [`.env.example`](../../.env.example) é a lista completa, com os valores
padrão e um comentário em cada grupo. Esta página diz **quando mudar** cada
uma. Depois de mudar o `.env`, aplique com:

```bash
docker compose up -d --wait
```

## Obrigatórias

| Variável            | O que é                                    | Observação                                                |
| ------------------- | ------------------------------------------ | --------------------------------------------------------- |
| `POSTGRES_PASSWORD` | senha do banco                             | trocar depois exige mudar também dentro do PostgreSQL      |
| `JWT_SECRET_KEY`    | chave que assina as sessões (32+ caracteres) | trocar derruba todas as sessões; os dados não mudam       |

## Produção (`docker-compose.prod.yml`)

| Variável                | Padrão      | Quando mudar                                                        |
| ----------------------- | ----------- | ------------------------------------------------------------------- |
| `COMPOSE_FILE`          | (comentada) | em produção: `docker-compose.yml:docker-compose.prod.yml`            |
| `DOMAIN`                | `localhost` | o domínio do site; com ele o Caddy pede o certificado               |
| `HTTP_PORT`             | `80`        | só para testes; o Let's Encrypt exige a 80                          |
| `HTTPS_PORT`            | `443`       | só para testes                                                      |
| `API_MEMORY_LIMIT`      | `4g`        | análises grandes falhando por memória: aumente                      |
| `API_CPUS`              | `2`         | servidor com mais CPUs                                              |
| `POSTGRES_MEMORY_LIMIT` | `1g`        | muitas pessoas ao mesmo tempo                                       |
| `POSTGRES_CPUS`         | `1`         | idem                                                                |
| `FRONTEND_MEMORY_LIMIT` | `512m`      | raramente                                                           |
| `FRONTEND_CPUS`         | `1`         | raramente                                                           |
| `REDIS_MEMORY_LIMIT`    | `256m`      | raramente (o Redis usa até 128 MB e descarta os mais antigos)       |

Com o complemento, `FRONTEND_BASE_URL` e `CORS_ORIGINS` passam a ser
`https://DOMAIN` e `COOKIE_SECURE` fica `true`, seja o que for que o `.env`
diga.

`HEAVY_TOOL_MEMORY_MB` (abaixo) precisa caber dentro de `API_MEMORY_LIMIT`,
com folga para a própria API (cerca de 1 GB).

## Aplicação

| Variável            | Padrão                   | Quando mudar                                              |
| ------------------- | ------------------------ | --------------------------------------------------------- |
| `ENVIRONMENT`       | `production`             | nunca em servidor                                         |
| `LOG_LEVEL`         | `INFO`                   | `DEBUG` para investigar um problema, por pouco tempo      |
| `FRONTEND_PORT`     | `3000`                   | só sem o complemento de produção                          |
| `FRONTEND_BASE_URL` | `http://localhost:3000`  | só sem o complemento: o endereço público (links dos e-mails) |
| `COOKIE_SECURE`     | `true`                   | nunca em servidor                                         |
| `POSTGRES_USER`     | `datamind`               | antes da primeira subida, se quiser outro nome            |
| `POSTGRES_DB`       | `datamind`               | idem                                                      |

## Cadastro (ADR-0024)

| Variável            | Padrão  | Quando mudar                                                                                                      |
| ------------------- | ------- | ----------------------------------------------------------------------------------------------------------------- |
| `REGISTRATION_CODE` | (vazia) | para só deixar criar conta quem tem o código de convite. Trocar o código não afeta as contas que já existem        |

## Limites de uso (ADR-0019)

`PASSWORD_MIN_LENGTH`, `RATE_LIMIT_AUTH_PER_MINUTE`,
`RATE_LIMIT_UPLOADS_PER_HOUR`, `RATE_LIMIT_ANALYSES_PER_HOUR`,
`RATE_LIMIT_PREDICTIONS_PER_MINUTE`, `RATE_LIMIT_EXPORTS_PER_MINUTE` e
`RATE_LIMIT_API_PER_MINUTE`. Mude quando pessoas legítimas esbarrarem nos
limites (a resposta é `429` com o tempo de espera). Detalhes em
[limits.md](../development/limits.md).

## Datasets e análises

| Variável                    | Padrão        | O que limita                                           |
| --------------------------- | ------------- | ------------------------------------------------------ |
| `UPLOAD_MAX_BYTES`          | 200 MB        | tamanho de um arquivo enviado                          |
| `XLSX_MAX_UNPACKED_BYTES`   | 1 GB          | `.xlsx` depois de descompactado                        |
| `DATASET_MAX_ROWS`          | 5 milhões     | linhas de um dataset                                   |
| `DATASET_MAX_COLUMNS`       | 1000          | colunas de um dataset                                  |
| `DATASET_MAX_VERSIONS`      | 20            | versões por dataset (limpezas)                         |
| `CLEANING_MAX_OPERATIONS`   | 20            | passos de uma limpeza (máximo 100)                     |
| `HEAVY_TOOL_MEMORY_MB`      | 2048          | memória de um treino ou detecção de anomalias          |
| `HEAVY_TOOL_TIMEOUT_SECONDS`| 300           | tempo de um treino ou detecção                         |
| `HEAVY_TOOL_MAX_ROWS`       | 100 000       | linhas usadas por eles (amostra acima disso)           |
| `PREDICT_MAX_BYTES`         | 5 MB          | CSV de previsões em lote                               |
| `PREDICT_MAX_ROWS`          | 10 000        | linhas desse CSV                                       |
| `SSE_POLL_SECONDS`, `SSE_HEARTBEAT_SECONDS`, `SSE_MAX_SECONDS` | 1, 15, 1800 | eventos ao vivo; raramente mudam |

## Integrações opcionais

- **E-mail** (`SMTP_HOST`, `SMTP_PORT`, `SMTP_USERNAME`, `SMTP_PASSWORD`,
  `SMTP_FROM`, `SMTP_STARTTLS`): sem `SMTP_HOST`, a recuperação de senha
  fica desligada e a tela avisa.
- **LLM** (`LLM_DEFAULT_MODEL` com `GEMINI_API_KEY` ou `ANTHROPIC_API_KEY`;
  `LLM_MAX_TOKENS_PER_ANALYSIS`; `LLM_REQUESTS_PER_MINUTE`; `LLM_PRICES`): sem modelo e chave, as
  análises usam o planejador por regras. Os números são sempre calculados
  pelas ferramentas Python, com ou sem LLM.
- **Telemetria** (`OTEL_EXPORTER_OTLP_ENDPOINT`, `OTEL_SERVICE_NAME`):
  vazia, desligada.

## Retenção (ADR-0019)

`RETENTION_DAYS_DELETED`, `RETENTION_DAYS_EVENTS`, `RETENTION_DAYS_SESSIONS`,
`RETENTION_DAYS_RESET_TOKENS`, `RETENTION_DAYS_AUDIT` e
`RETENTION_INTERVAL_HOURS`. Mude conforme a política de privacidade da sua
organização; o que passa do prazo é apagado **de vez**, inclusive dos
backups novos.

## Só na demonstração grátis (ADR-0024)

Ficam no [`render.yaml`](../../render.yaml) e nos painéis do Render e da
Vercel, não no `.env`. No Docker, deixe como está.

| Variável                  | Padrão  | O que faz                                                                                                     |
| ------------------------- | ------- | ------------------------------------------------------------------------------------------------------------- |
| `DEMO_MODE`               | `false` | mostra no alto do site o aviso para usar só dados fictícios                                                   |
| `ORIGIN_SECRET`           | (vazia) | a API só responde a pedidos com este segredo (32+ caracteres), que a Vercel coloca; `/health` continua aberto |
| `STORAGE_BACKEND`         | `local` | `database` guarda no PostgreSQL uma cópia de cada arquivo, para servidores que perdem o disco                 |
| `STORAGE_MAX_TOTAL_BYTES` | 700 MB  | com `database`, o total de arquivos no banco; ao chegar nele, o envio é recusado                              |
| `API_INTERNAL_URL`        | —       | na Vercel, o endereço do Render, sem barra no fim. No Docker, o Compose já preenche                           |

O passo a passo está em [demo.md](demo.md).
