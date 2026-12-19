# Arquitetura multiagentes

> Decisão base: [ADR-0005](../decisions/0005-agent-runtime-adk-dag-executor.md).
> Princípio: **o LLM decide e interpreta; ferramentas Python calculam.**

## 1. Grafo de agentes

```mermaid
flowchart TB
    USER(["Pedido do usuário<br/>+ dataset_id"])
    ORCH["Orchestrator Agent<br/>planeja · valida · consolida"]
    VALID{{"PlanValidator<br/>(Python)"}}
    ENGINE["ExecutionEngine<br/>(Python, DAG)"]

    DE["Data Engineer"]
    DA["Data Analyst"]
    ST["Statistician"]
    AN["Anomaly Detection"]
    ML["ML Engineer"]
    VZ["Visualization"]
    RP["Report"]

    USER --> ORCH -->|ExecutionPlan| VALID
    VALID -->|inválido: feedback, 1 replanejamento| ORCH
    VALID -->|válido| ENGINE
    ENGINE --> DE
    DE -->|dataset_version_id preparado| DA & ST & AN & ML
    DA & ST & AN & ML -->|result refs| VZ
    DA & ST & AN & ML & VZ -->|result refs| RP
    RP -->|ReportContent| ENGINE
    ENGINE -->|status final + resultados| ORCH
```

O desenho acima é o plano *completo*. Pedidos menores geram planos menores:
"qual a correlação entre preço e quantidade?" vira apenas
`Data Engineer (inspeção) → Data Analyst (correlation_analysis) → Visualization`.

## 2. Comunicação entre agentes

Agentes **não conversam por texto livre**. Toda comunicação passa pelo
`ExecutionEngine` em contratos Pydantic persistidos.

```mermaid
sequenceDiagram
    autonumber
    participant E as ExecutionEngine
    participant DB as PostgreSQL
    participant A as Especialista (ADK LlmAgent)
    participant CB as before_tool_callback
    participant T as Tool (Python)
    participant L as LLM

    E->>DB: task.status = running · agent_execution criado · evento agent.started
    E->>A: TaskInput {objective, dataset_version_id, upstream_results[]}
    A->>L: instruções versionadas + TaskInput + catálogo de ferramentas do papel
    L-->>A: chamada de ferramenta {name, args}
    A->>CB: valida papel ↔ ferramenta, args (Pydantic), escopo do usuário
    CB->>T: execução (process pool se heavy)
    T-->>A: ToolResult estruturado (+ resumo compacto para o LLM)
    A->>L: resultado resumido, delimitado como DADO
    L-->>A: AgentOutput (output_schema)
    A-->>E: AgentOutput validado
    E->>DB: analysis_results · agent_execution(completed, tokens, custo) · evento agent.completed
```

### 2.1 Contratos

```python
class PlannedTask(BaseModel):
    task_key: str                 # "eda_correlations"
    agent: AgentName              # enum fechado
    objective: str
    tools: list[ToolName]         # subconjunto das ferramentas do agente
    depends_on: list[str]         # task_keys
    parameters: dict[str, JsonValue]
    expected_output: str
    requires_approval: bool = False

class ExecutionPlan(BaseModel):
    analysis_id: UUID
    objective: str
    dataset_id: UUID
    analysis_type: AnalysisType
    tasks: list[PlannedTask]      # 1..ANALYSIS_MAX_TASKS

class TaskInput(BaseModel):
    task_key: str
    objective: str
    dataset_version_id: UUID
    parameters: dict[str, JsonValue]
    upstream: list[ResultRef]     # referências, nunca o dataset

class ResultRef(BaseModel):
    result_id: UUID
    result_type: ResultType
    title: str
    summary: dict[str, JsonValue] # números-chave já calculados, compactos

class AgentOutput(BaseModel):
    status: Literal["completed", "partial", "failed"]
    result_ids: list[UUID]        # resultados criados pelas ferramentas
    interpretation: str | None    # texto do LLM; None no modo sem LLM
    findings: list[Finding]       # cada Finding cita result_id + campo
    limitations: list[str]
    produced_version_id: UUID | None  # só Data Engineer
```

- `upstream` carrega **referências e resumos**, nunca linhas do dataset.
- Cada `Finding` deve citar o `result_id` e o campo de origem; achados sem
  citação são descartados pelo engine.

## 3. Catálogo de agentes

| Agente | Responsabilidade | Ferramentas | Saída principal |
|---|---|---|---|
| **Orchestrator** | Entender intenção, criar `ExecutionPlan`, consolidar | nenhuma (só leitura de `DatasetSummary` e catálogo) | `ExecutionPlan`, resumo final |
| **Data Engineer** | Schema, tipos, nulos, duplicatas, inconsistências, limpeza autorizada, nova versão | `inspect_dataset`, `profile_dataset`, `detect_missing_values`, `detect_duplicates`, `detect_type_inconsistencies`, `clean_dataset`*, `transform_columns`*, `generate_data_quality_report` | `DataQualityReport`, `dataset_version_id` |
| **Data Analyst** | EDA, tendências, correlações, distribuições, comparações | `descriptive_statistics`, `correlation_analysis`, `distribution_analysis`, `categorical_analysis`, `numerical_analysis`, `groupby_analysis`, `trend_analysis`, `generate_eda_report` | `EdaReport` |
| **Statistician** | Testes com checagem de pressupostos | `normality_test`, `hypothesis_testing`, `confidence_interval`, `t_test`, `chi_square_test`, `anova_test`, `statistical_correlation`, `regression_analysis` | `StatisticalReport` |
| **ML Engineer** | Detectar problema, treinar, validar, comparar, registrar, prever | `detect_ml_problem`, `recommend_algorithms`, `prepare_ml_dataset`, `train_model`, `evaluate_model`, `compare_models`, `generate_predictions`, `register_model`* | `ModelComparison`, `ml_model_id` |
| **Anomaly Detection** | Outliers uni/multivariados, séries temporais, severidade | `detect_outliers`, `isolation_forest_analysis`, `statistical_outlier_analysis`, `time_series_anomaly_detection`, `anomaly_explanation` | `AnomalyReport` |
| **Visualization** | Escolher e gerar gráficos a partir de resultados | `create_histogram`, `create_scatter_plot`, `create_line_chart`, `create_bar_chart`, `create_box_plot`, `create_correlation_heatmap`, `create_confusion_matrix`, `create_forecast_chart` | `visualization_ids` |
| **Report** | Consolidar, resumir, limitações, recomendações | `build_report_sections` (determinística), `export_report` | `ReportContent` |

\* Ferramentas que **criam artefatos persistentes** (nova versão de dataset,
modelo registrado). Quando a configuração `REQUIRE_APPROVAL_FOR` incluir a
ação, a tarefa entra em `waiting_approval` e só continua após
`POST /analyses/{id}/approve`.

Cada agente é declarado em código com: `name`, `description`,
`responsibility`, `instruction` (arquivo de prompt versionado em
`app/agents/<agente>/prompts/vN.md`), `allowed_tools`, `model`
(resolvido por configuração), `limits` (timeout, máx. chamadas de ferramenta,
máx. tokens), `input_schema` e `output_schema`. O registro é **imutável em
tempo de execução**: nenhum agente altera instruções ou permissões de outro.

## 4. Estados e transições

```mermaid
stateDiagram-v2
    [*] --> pending
    pending --> planning: worker reivindica job
    planning --> running: plano válido
    planning --> failed: plano inválido após replanejamento
    running --> waiting_approval: tarefa requer aprovação
    waiting_approval --> running: aprovado
    waiting_approval --> cancelled: rejeitado
    running --> completed: todas as tarefas obrigatórias concluídas
    running --> failed: tarefa crítica falhou sem alternativa
    pending --> cancelled
    planning --> cancelled
    running --> cancelled: cancelamento solicitado
    completed --> [*]
    failed --> [*]
    cancelled --> [*]
```

Tarefas usam os mesmos estados (exceto `planning`) mais `skipped` (dependência
falhou e a tarefa não é crítica).

## 5. Tratamento de falhas

| Falha | Comportamento |
|---|---|
| Ferramenta lança erro de validação | Erro estruturado devolvido ao LLM (1 correção permitida); depois a tarefa falha. |
| Timeout de ferramenta/tarefa | Processo filho encerrado; retry com backoff exponencial + jitter até `TASK_MAX_RETRIES`. |
| LLM retorna saída fora do schema | Uma nova tentativa com o erro de validação; depois a tarefa falha. |
| LLM indisponível (429/5xx) | Retry com backoff; esgotado → tarefa `failed` com `llm_unavailable`. |
| Tarefa não crítica falha | Dependentes viram `skipped`; a análise conclui como `completed` com aviso de resultado parcial. |
| Tarefa crítica falha (ex.: Data Engineer) | Análise `failed`; resultados já produzidos continuam consultáveis. |
| Orçamento de tokens esgotado | Tarefas pendentes `skipped`, relatório gerado com o que existe, aviso explícito. |
| Worker morre no meio | Heartbeat vence, job volta à fila; tarefas `completed` não são refeitas (idempotência por `task_key`). |

**Nunca** uma tarefa falha é reportada como sucesso: o relatório lista tarefas
falhas e puladas em "Limitações".

## 6. Segurança e prompt injection

- Instruções do sistema ficam em `static_instruction`; o pedido do usuário e os
  resumos de ferramentas entram como conteúdo, envoltos em marcadores
  `<dataset_data>…</dataset_data>` com a regra explícita de que nada ali é
  instrução.
- Valores de células nunca são enviados em massa ao LLM: apenas estatísticas,
  nomes de colunas (truncados e saneados) e amostras limitadas e configuráveis.
- O `before_tool_callback` rejeita: ferramenta fora do papel, `dataset_version_id`
  de outro escopo, parâmetros inválidos, colunas inexistentes.
- O LLM não vê ids internos de outros usuários, chaves ou caminhos de arquivo.

## 7. Avaliação de agentes

- **Testes determinísticos** (sem LLM): cada ferramenta com datasets de
  propriedades conhecidas (ex.: correlação construída = 0,8; outliers injetados
  em posições conhecidas; dataset de classificação separável).
- **Testes de orquestração** com um `FakeLlm` (somente em `tests/`) que devolve
  respostas roteirizadas: planos válidos e inválidos, JSON malformado, timeouts,
  ferramenta não autorizada, cancelamento no meio, falha parcial.
- **Avaliação com LLM real** (opcional, manual ou em CI noturno com chave):
  conjunto versionado de pedidos → critérios verificáveis (agentes escolhidos,
  ferramentas chamadas, ausência de números não fundamentados), nunca
  comparação exata de texto.
- Métricas acompanhadas por execução: latência, tokens, custo estimado,
  tentativas e taxa de sucesso por agente (alimentam a página Agent Monitoring).
