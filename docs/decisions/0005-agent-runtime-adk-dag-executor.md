# ADR-0005 — Runtime de agentes: Google ADK + executor de DAG próprio

- **Status:** Aceita
- **Data:** 2026-12-19

## Contexto
A especificação exige Google ADK, um Orchestrator que planeja e delega,
especialistas com ferramentas restritas, dependências entre tarefas, execução
paralela segura, timeout, retry, cancelamento, aprovação humana, resultados
parciais e persistência de todo o estado. Também exige abstração de provedor
de LLM (Gemini primeiro, Claude e outros depois).

O ADK oferece delegação dinâmica entre agentes (`sub_agents`, `transfer_to_agent`,
`AgentTool`). Nesse modo, porém, **o LLM decide o fluxo em tempo de execução**,
o que dificulta garantir dependências, persistir cada passo, aplicar aprovação
humana e reproduzir uma análise.

## Decisão
Separar **planejamento** (LLM) de **execução** (código determinístico):

1. **Orchestrator Agent** (ADK `LlmAgent` com `output_schema=ExecutionPlan`)
   transforma o pedido do usuário em um plano: tarefas, agente responsável,
   dependências, ferramentas, resultados esperados.
2. O plano é **validado em Python** antes de qualquer execução: agentes e
   ferramentas existem no registro, cada ferramenta pertence ao agente, o grafo
   é acíclico, colunas citadas existem no dataset, limites de tarefas/agentes
   respeitados. Plano inválido → um replanejamento com o erro como feedback;
   falha de novo → análise `failed`.
3. Um **`ExecutionEngine`** próprio executa o DAG: tarefas prontas rodam em
   paralelo (limite configurável), dependentes esperam, cada tarefa tem
   timeout e política de retry, e cada transição de estado é persistida e
   publicada como evento.
4. Cada tarefa é executada por um **especialista ADK** (`LlmAgent`) que recebe
   apenas suas ferramentas (`FunctionTool`), um `ToolContext` com o escopo
   (usuário, projeto, versão do dataset) e devolve um `output_schema` Pydantic.
5. Um `before_tool_callback` comum faz **autorização, validação de parâmetros,
   auditoria e telemetria** de toda chamada de ferramenta.
6. **Abstração de provedor:** um `ModelResolver` nosso lê `AGENT_<NOME>_MODEL`
   / `LLM_DEFAULT_MODEL` e devolve o identificador aceito pelo registro do ADK
   (`gemini-*`, `claude-*` ou `LiteLlm`). Nenhum código de agente conhece o
   provedor.
7. **Versionamento:** cada agente tem `agent_version` e `prompt_version`
   declarados no código; ambos, mais provedor e modelo, são gravados em
   `agent_executions`.

## Alternativas consideradas
- **Delegação 100% pelo ADK (`sub_agents`):** menos código, mas fluxo opaco,
  difícil de pausar para aprovação, reproduzir e auditar.
- **LangGraph / CrewAI:** fora da stack obrigatória.
- **Sem framework de agentes:** perderíamos o ecossistema de modelos e
  ferramentas do ADK, que a especificação exige.

## Consequências
- Execuções são reproduzíveis: o plano salvo pode ser reexecutado.
- O LLM nunca calcula números; apenas escolhe ferramentas e interpreta
  resultados estruturados.
- Mais código próprio no executor, coberto por testes com um modelo falso.
