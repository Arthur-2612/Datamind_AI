# ADR-0015 — Motor de análises simplificado para a Fase 3

- **Status:** Aceita (aprovada pelo dono do projeto em 2026-12-19)
- **Data:** 2026-12-19

## Contexto
A Fase 3 entrega a primeira análise multiagente: o sistema monta um plano de
tarefas, os agentes Data Engineer e Data Analyst executam ferramentas Python
com cálculos reais e o resultado fica salvo e consultável.

O plano original (ADR-0004, ADR-0005 e ADR-0011) prevê, já nesta fase: fila de
jobs no PostgreSQL com worker separado, seis tabelas novas (análises, tarefas,
execuções, resultados, eventos e aprovações), motor de DAG com tarefas em
paralelo e retry, e ferramentas rodando num pool de processos com limites de
memória.

O dono do projeto está aprendendo e pediu código mais simples. A Fase 2 já
mostrou que `BackgroundTasks` resolve bem o processamento de um usuário por
vez (ADR-0014). As ferramentas das Fases 3 (qualidade e estatística
descritiva) são leves; o trabalho pesado (treino de modelos) só chega na
Fase 4. Eventos em tempo real são da Fase 5, e aprovações humanas não são
usadas por nenhuma ferramenta desta fase.

## Decisão
Manter a ideia central da ADR-0005 — **o LLM planeja e interpreta; código
Python valida o plano e faz todas as contas** — com menos peças:

1. **Duas tabelas:** `analyses` (pedido, tipo, plano em JSON, status, erro) e
   `analysis_tasks` (uma linha por tarefa: agente, ferramenta, parâmetros,
   dependências, status, resultado em JSON, interpretação, tempos). Execuções,
   eventos e aprovações ganham tabelas próprias quando forem usadas.
2. **Execução com `BackgroundTasks`**, como na ingestão (ADR-0014): a API cria
   a análise, responde 202 e executa em segundo plano. Análises interrompidas
   por desligamento viram `failed` ao iniciar a API.
3. **Tarefas em sequência**, em ordem de dependência (ordenação topológica),
   sem paralelismo nem retry automático. Uma tarefa que falha é registrada com
   o motivo; as que dependem dela são marcadas como puladas; as demais
   continuam (resultado parcial). O cancelamento é verificado entre tarefas.
4. **Ferramentas** são funções Python puras e tipadas, registradas num
   dicionário imutável (`ToolSpec`: nome, agente dono, parâmetros Pydantic,
   descrição). Recebem o caminho do Parquet já verificado no escopo do
   usuário e devolvem dados estruturados. Rodam numa thread
   (`asyncio.to_thread`). O isolamento por processo da ADR-0011 fica para as
   ferramentas pesadas da Fase 4.
5. **Planejamento:** tipos `data_quality` e `exploratory` têm templates de
   plano determinísticos (ADR-0006). Com um LLM configurado, o Orchestrator
   (ADK `LlmAgent` com `output_schema`) transforma a pergunta em texto livre
   num plano usando só as ferramentas registradas; o plano passa pelo mesmo
   `PlanValidator` (agentes, ferramentas, colunas existentes, grafo
   acíclico, limite de tarefas). Plano inválido → uma nova tentativa com o
   erro; inválido de novo → usa o template do tipo escolhido.
6. **Interpretação:** com LLM, o agente dono de cada tarefa recebe o
   resultado estruturado e escreve um resumo curto, tratando o conteúdo do
   dataset como dado. Sem LLM, nenhum texto é gerado e a interface informa
   que a interpretação por IA está indisponível.
7. **Camada de LLM:** um `ModelResolver` lê `LLM_DEFAULT_MODEL` e a chave do
   provedor (Gemini ou Claude) e cria os agentes do ADK. Os testes usam um
   modelo falso que existe só em `backend/tests/`.
8. **Interface mínima:** na página do dataset, um botão para iniciar uma
   análise (tipo e pergunta opcional) e uma página da análise com o plano, o
   status de cada tarefa e os resultados em tabelas. O workspace completo com
   chat e eventos ao vivo continua na Fase 5.

## Alternativas consideradas
- **Plano original completo agora:** cobre cargas que ainda não existem e
  dobra o volume de código a estudar nesta fase.
- **Delegação livre entre agentes do ADK:** fluxo decidido pelo LLM, difícil
  de validar, reproduzir e testar (mesmo motivo da ADR-0005).

## Consequências
- Menos código e um fluxo que dá para seguir linha a linha.
- Uma análise por vez roda sem paralelismo entre tarefas; com as ferramentas
  leves desta fase isso leva segundos.
- Uma tarefa travada não pode ser interrompida à força (threads não são
  encerráveis); os limites de linhas e colunas da ingestão mantêm as
  ferramentas desta fase rápidas. A Fase 4 reavalia fila, worker e
  isolamento por processo antes de incluir treino de modelos, com uma nova
  ADR.
- A ADR-0004 continua valendo como plano para quando houver trabalho pesado;
  a ADR-0011 passa a valer a partir da Fase 4.
