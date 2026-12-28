# Modelo de dados — PostgreSQL

> SQLAlchemy 2 + Alembic. Todas as mudanças de schema passam por migration.

## 1. Convenções

- Chaves primárias `id UUID` geradas na aplicação (UUIDv7, ordenável por tempo,
  melhora a localidade dos índices).
- Timestamps `TIMESTAMPTZ` em **UTC**, `created_at` com `DEFAULT now()`;
  `updated_at` mantido pela aplicação.
- Status como `TEXT` + `CHECK` (mais fácil de migrar que `ENUM` do PostgreSQL),
  espelhados em `StrEnum` no Python.
- `JSONB` só para estrutura realmente variável (schema de colunas, perfis,
  planos, resultados, métricas). Relações nunca ficam em JSON.
- Toda FK tem índice. Nomes de constraints padronizados pela `MetaData`
  (`pk_`, `fk_`, `uq_`, `ck_`, `ix_`).
- **Exclusão lógica** (`deleted_at`) em `projects`, `datasets` e `ml_models`:
  o usuário "exclui", os registros somem de todas as consultas, e um job de
  retenção apaga fisicamente (banco + arquivos) após `RETENTION_DAYS_DELETED`
  (padrão 30).

## 2. Diagrama entidade-relacionamento

```mermaid
erDiagram
    users ||--o{ user_sessions : has
    users ||--o{ password_reset_tokens : has
    users ||--o{ projects : owns
    users ||--o{ audit_logs : performs
    projects ||--o{ datasets : contains
    projects ||--o{ analyses : contains
    projects ||--o{ ml_models : contains
    projects ||--o{ conversations : contains
    datasets ||--o{ dataset_versions : versions
    dataset_versions ||--o{ dataset_versions : "parent of"
    datasets ||--o{ analyses : "analyzed by"
    dataset_versions ||--o{ analyses : "input of"
    analyses ||--o{ agent_tasks : plans
    analyses ||--o{ agent_executions : runs
    analyses ||--o{ analysis_results : produces
    analyses ||--o{ analysis_events : emits
    analyses ||--o{ visualizations : shows
    analyses ||--o{ reports : summarizes
    analyses ||--o{ approvals : requires
    analyses ||--o{ ml_models : trains
    agent_executions ||--o{ agent_tasks : executes
    agent_executions ||--o{ analysis_results : creates
    analysis_results ||--o{ visualizations : "rendered as"
    agent_tasks ||--o{ approvals : "gated by"
    conversations ||--o{ messages : has
    messages |o--o| analyses : "may start"
    jobs }o--|| analyses : "executes (optional)"
    jobs }o--|| datasets : "ingests (optional)"

    users {
        uuid id PK
        text name
        citext email UK
        text password_hash
        bool is_active
        jsonb preferences
        timestamptz created_at
        timestamptz updated_at
    }
    user_sessions {
        uuid id PK
        uuid user_id FK
        uuid family_id
        text refresh_token_hash UK
        text user_agent
        inet ip_address
        timestamptz expires_at
        timestamptz rotated_at
        timestamptz revoked_at
        timestamptz created_at
    }
    password_reset_tokens {
        uuid id PK
        uuid user_id FK
        text token_hash UK
        timestamptz expires_at
        timestamptz used_at
    }
    projects {
        uuid id PK
        uuid user_id FK
        text name
        text description
        text status
        timestamptz deleted_at
        timestamptz created_at
        timestamptz updated_at
    }
    datasets {
        uuid id PK
        uuid project_id FK
        uuid uploaded_by FK
        text original_filename
        text storage_path
        text file_format
        bigint file_size
        text checksum_sha256
        bigint row_count
        int column_count
        jsonb schema_json
        jsonb profile_json
        text status
        text error_message
        timestamptz deleted_at
        timestamptz created_at
    }
    dataset_versions {
        uuid id PK
        uuid dataset_id FK
        uuid parent_version_id FK
        uuid created_by FK
        int version_number
        text storage_key
        text status
        text error_message
        jsonb transformation_metadata
        bigint row_count
        int column_count
        jsonb profile
        timestamptz created_at
    }
    analyses {
        uuid id PK
        uuid project_id FK
        uuid dataset_id FK
        uuid dataset_version_id FK
        uuid requested_by FK
        text title
        text user_prompt
        text analysis_type
        jsonb execution_plan
        text status
        text idempotency_key
        int tokens_input
        int tokens_output
        numeric cost_estimate_usd
        timestamptz cancel_requested_at
        timestamptz started_at
        timestamptz completed_at
        text error_message
        timestamptz created_at
    }
    agent_executions {
        uuid id PK
        uuid analysis_id FK
        text agent_name
        text agent_version
        text model_provider
        text model_name
        text prompt_version
        text status
        int attempt
        jsonb input_data
        jsonb output_data
        int tokens_input
        int tokens_output
        numeric cost_estimate_usd
        text error_message
        timestamptz started_at
        timestamptz completed_at
        int duration_ms
    }
    agent_tasks {
        uuid id PK
        uuid analysis_id FK
        uuid agent_execution_id FK
        text task_key
        text task_name
        text agent_name
        text description
        jsonb dependencies
        jsonb input_schema
        jsonb output_schema
        text status
        jsonb result
        timestamptz created_at
        timestamptz completed_at
    }
    analysis_results {
        uuid id PK
        uuid analysis_id FK
        uuid agent_execution_id FK
        text result_type
        text title
        text description
        jsonb result_data
        timestamptz created_at
    }
    analysis_events {
        bigint id PK
        uuid analysis_id FK
        int sequence
        text event_type
        uuid task_id
        text agent_name
        jsonb payload
        timestamptz created_at
    }
    visualizations {
        uuid id PK
        uuid analysis_id FK
        uuid result_id FK
        text chart_type
        text title
        jsonb configuration
        jsonb data
        timestamptz created_at
    }
    ml_models {
        uuid id PK
        uuid project_id FK
        uuid dataset_id FK
        uuid dataset_version_id FK
        uuid analysis_id FK
        text name
        text algorithm
        text problem_type
        text target_column
        jsonb features
        jsonb metrics
        jsonb input_schema
        text artifact_path
        int model_version
        text status
        timestamptz deleted_at
        timestamptz created_at
    }
    conversations {
        uuid id PK
        uuid project_id FK
        uuid user_id FK
        text title
        timestamptz created_at
        timestamptz updated_at
    }
    messages {
        uuid id PK
        uuid conversation_id FK
        uuid analysis_id FK
        text role
        text content
        jsonb metadata
        timestamptz created_at
    }
    reports {
        uuid id PK
        uuid analysis_id FK
        text title
        jsonb content
        text file_path
        text format
        timestamptz created_at
    }
    approvals {
        uuid id PK
        uuid analysis_id FK
        uuid task_id FK
        text requested_action
        text description
        text status
        uuid approved_by FK
        timestamptz created_at
        timestamptz resolved_at
    }
    audit_logs {
        uuid id PK
        uuid user_id FK
        text action
        text resource_type
        uuid resource_id
        jsonb metadata
        inet ip_address
        timestamptz created_at
    }
    stored_files {
        text key PK
        bytea content
        bigint size
        timestamptz created_at
    }
    jobs {
        uuid id PK
        text kind
        uuid analysis_id FK
        uuid dataset_id FK
        jsonb payload
        text status
        int attempts
        int max_attempts
        text locked_by
        timestamptz locked_at
        timestamptz heartbeat_at
        timestamptz run_after
        text last_error
        timestamptz created_at
        timestamptz finished_at
    }
```

## 3. Entidades adicionadas à especificação (e por quê)

| Entidade / coluna                                                 | Motivo                                                                                    |
| ----------------------------------------------------------------- | ----------------------------------------------------------------------------------------- |
| `user_sessions`                                                   | Refresh tokens com hash, rotação e revogação; tela "Gerenciamento de sessões" (ADR-0008). |
| `password_reset_tokens`                                           | Recuperação de senha exigida na tela de login.                                            |
| `analysis_events`                                                 | SSE com reconexão e consulta posterior (ADR-0009).                                        |
| `jobs`                                                            | Fila persistente do worker (ADR-0004).                                                    |
| `analyses.dataset_version_id`, `ml_models.dataset_version_id`     | Reprodutibilidade: saber exatamente qual versão dos dados foi usada.                      |
| `analyses.idempotency_key`, `cancel_requested_at`, tokens e custo | Idempotência, cancelamento e controle de custos de LLM.                                   |
| `agent_executions.attempt`, tokens e custo                        | Retry auditável e métricas do Agent Monitoring.                                           |
| `agent_tasks.task_key`, `agent_name`                              | Identificador estável no plano para dependências e retomada.                              |
| `ml_models.input_schema`                                          | Validar entrada de previsões (tipos e colunas).                                           |
| `datasets.checksum_sha256`, `error_message`                       | Detectar reenvio do mesmo arquivo e explicar falhas de ingest.                            |
| `messages.analysis_id`                                            | Ligar uma mensagem do chat à análise que ela iniciou.                                     |
| `ml_models.artifact_sha256`                                       | Conferir o arquivo do modelo antes de abri-lo: um _pickle_ executa código (ADR-0018).     |
| `ml_models.classes`, `training_rows`                              | Mostrar as classes possíveis e o tamanho do treino sem abrir o arquivo.                   |

### Desvios da Fase 6 (ADR-0018)

- **Sem tabela `reports`:** o relatório é a própria análise concluída
  (`analyses.report` + resultados das tarefas). O PDF e o CSV são gerados a
  cada download, sem arquivo guardado.
- **`ml_models` sem `status`:** o modelo só tem um estado (pronto); a
  exclusão lógica (`deleted_at`) cobre o resto.
- `ml_models.name` é a coluna prevista; a versão cresce por projeto e nome,
  contando os excluídos, então um número de versão nunca é reutilizado.

### Versões e limpeza (ADR-0020, migration 0013)

- Cada versão tem o próprio `status` (`processing`, `ready`, `failed`) e o
  próprio `profile`. A **versão atual** é a de maior número que está `ready`.
- `datasets.row_count`, `column_count` e `profile` são uma **cópia** da versão
  atual, atualizada na mesma transação em que uma versão fica pronta. As
  telas e listas leem o dataset sem precisar de _join_.
- `transformation_metadata` guarda `base_version`, a receita (`operations`) e,
  depois de aplicada, o que cada passo mudou (`results`), contado pelo pandas.
- A versão 1 vem do upload: `parent_version_id` e `transformation_metadata`
  ficam vazios.
- Uma versão que falha não muda o dataset nem a versão base. Versões não são
  apagadas uma a uma; saem com o dataset, pela retenção.

## 4. Constraints principais

- `users.email` único com `citext` (sem duplicidade por maiúsculas).
- `uq_projects_user_name` em `(user_id, name)` **onde `deleted_at IS NULL`** (índice único parcial).
- `uq_dataset_versions` em `(dataset_id, version_number)`.
- `uq_agent_tasks_key` em `(analysis_id, task_key)`.
- `uq_analysis_events_seq` em `(analysis_id, sequence)`.
- `uq_analyses_idempotency` em `(requested_by, idempotency_key)` onde não nulo.
- `uq_ml_models_version` em `(project_id, name, model_version)`.
- `CHECK` em todos os `status`, `role` (`user`/`assistant`/`system`),
  `file_format` (`csv`/`xlsx`/`parquet`/`json`), `problem_type`, `format`.
- `dataset_versions.status` em `processing`/`ready`/`failed` (migration 0013).
- `CHECK (file_size > 0)`, `CHECK (version_number >= 1)`,
  `CHECK (attempts <= max_attempts)`, `CHECK (completed_at >= started_at)`.

### Comportamento de exclusão

| Relação                                                                                  | `ON DELETE`                              | Motivo                                                  |
| ---------------------------------------------------------------------------------------- | ---------------------------------------- | ------------------------------------------------------- |
| projeto → datasets, análises, modelos, conversas                                         | `CASCADE` (só na purga física)           | O projeto é a fronteira de isolamento.                  |
| análise → tarefas, execuções, resultados, eventos, visualizações, relatórios, aprovações | `CASCADE`                                | Fazem parte da análise.                                 |
| análise → `ml_models.analysis_id`                                                        | `SET NULL`                               | Um modelo registrado sobrevive à análise que o treinou. |
| dataset → análises                                                                       | `RESTRICT` enquanto houver análise ativa | Evita apagar dados em uso.                              |
| usuário → `audit_logs.user_id`                                                           | `SET NULL`                               | A trilha de auditoria permanece.                        |

**Cópia dos arquivos (`stored_files`, ADR-0024).** Só é usada com
`STORAGE_BACKEND=database`, em servidores que perdem o disco. A chave é o mesmo
caminho do arquivo no disco (`datasets/{id}/…` ou
`models/{projeto}/{modelo}.joblib`). Não há FK: um arquivo pode ser de um
dataset, de uma versão ou de um modelo. Quem apaga a cópia é a mesma retenção
que apaga o registro.

## 5. Índices (baseados em padrões de acesso)

| Consulta                                  | Índice                                                                                       |
| ----------------------------------------- | -------------------------------------------------------------------------------------------- |
| Listar projetos do usuário por recência   | `(user_id, updated_at DESC) WHERE deleted_at IS NULL`                                        |
| Listar datasets de um projeto             | `(project_id, created_at DESC) WHERE deleted_at IS NULL`                                     |
| Listar análises de um projeto / histórico | `(project_id, created_at DESC)`                                                              |
| Análises em andamento do usuário          | `(requested_by, status) WHERE status IN ('pending','planning','running','waiting_approval')` |
| Replay de eventos SSE                     | `uq_analysis_events_seq (analysis_id, sequence)`                                             |
| Worker reivindica próximo job             | `(status, run_after) WHERE status = 'queued'`                                                |
| Recuperar jobs travados                   | `(heartbeat_at) WHERE status = 'running'`                                                    |
| Métricas por agente                       | `agent_executions (agent_name, started_at DESC)`                                             |
| Sessão pelo refresh token                 | `uq user_sessions.refresh_token_hash`                                                        |
| Auditoria por recurso                     | `audit_logs (resource_type, resource_id, created_at DESC)`                                   |

Índices GIN em JSONB **não** serão criados até existir consulta que os justifique.

## 6. Isolamento de dados

- Toda consulta de recurso parte do dono: `projects.user_id = :current_user`;
  demais tabelas são alcançadas por _join_ com o projeto.
- Repositórios exigem o `user_id` como parâmetro obrigatório; não existe
  "buscar dataset por id" sem escopo.
- Teste automatizado para cada endpoint: usuário B recebe **404** ao acessar
  recursos do usuário A.
- _(Avaliado e adiado)_ Row-Level Security do PostgreSQL: protege contra bugs
  de query, mas complica pool de conexões e migrations. Reavaliado na Fase 7.

## 7. Retenção

| Dado                                | Política padrão (configurável)    |
| ----------------------------------- | --------------------------------- |
| Projetos/datasets/modelos excluídos | Purga física após 30 dias         |
| `analysis_events`                   | 90 dias após conclusão da análise |
| `user_sessions` expiradas/revogadas | 30 dias                           |
| `password_reset_tokens`             | 7 dias                            |
| `jobs` concluídos                   | 14 dias                           |
| `audit_logs`                        | 365 dias                          |

Executado por um job periódico `retention_cleanup` no worker.

**Como foi implementado (Fase 7, ADR-0019):** não há worker separado, então a
retenção roda dentro da API a cada `RETENTION_INTERVAL_HOURS` (padrão 24 h; a
primeira execução 10 minutos depois de a API subir) e também pelo comando
`python -m app.retention`. Uma trava do PostgreSQL
(`pg_try_advisory_xact_lock`) impede duas execuções ao mesmo tempo. As linhas
são apagadas numa transação e os arquivos só depois do commit. Cada execução
que apaga algo grava `retention.purged` em `audit_logs`. A tabela `jobs` não
existe (ADR-0014), então não há política para ela. `llm_calls` sai junto com a
análise (cascata).

## 8. Migrations e operação

- Uma migration por mudança lógica, sempre com `downgrade` implementado.
- O container `migrate` roda `alembic upgrade head` antes da API subir.
- Teste de CI: `upgrade head → downgrade base → upgrade head` em banco vazio.
- Backup: `pg_dump` + cópia do volume `storage`, documentado na Fase 8.
