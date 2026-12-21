# ADR-0017 — Experiência de execução da Fase 5 (eventos, conversas e workspace)

- **Status:** Aceita (aprovada pelo dono do projeto em 2026-12-21)
- **Data:** 2026-12-21

## Contexto
A Fase 5 (backlog, itens 5.1 a 5.10) leva a experiência de execução para
o tempo real: eventos ao vivo, um chat que inicia análises, um workspace
com chat, contexto e execução, o plano em forma de grafo, uma linha do tempo
dos agentes, monitoramento e histórico.

Hoje a página da análise consulta o servidor a cada 2 segundos e só vê o
estado atual: não sabe quando cada passo começou, quanto durou nem a ordem
dos acontecimentos. Não existem conversas.

A ADR-0009 previa eventos gravados no banco **e** publicados no Redis
(pub/sub). Desde a ADR-0015, a API roda o motor dentro do próprio processo,
com um único processo do Uvicorn (`backend.Dockerfile`). O dono do projeto
prefere a solução mais simples que seja correta.

## Decisão

### 1. Log de eventos no banco (aplica a ADR-0009 sem o Redis)
- Nova tabela **`analysis_events`**: `id`, `analysis_id`, `sequence`
  (1, 2, 3… por análise, único com `analysis_id`), `event_type`,
  `task_key` (opcional), `payload` (JSON) e `created_at`.
- O motor grava cada evento **na mesma transação** que muda o estado, então
  evento e estado nunca discordam.
- Eventos (sem nada token a token):

| Evento | Quando | `payload` |
|---|---|---|
| `analysis.planning` | o plano começa a ser montado | `{}` |
| `analysis.planned` | plano validado | `{planner, tasks: [{key, title, agent, depends_on}]}` |
| `task.started` | um passo começa | `{agent, title}` |
| `task.completed` | um passo termina | `{duration_ms}` |
| `task.failed` | um passo falha | `{duration_ms, message}` |
| `task.skipped` | dependência não concluída | `{message}` |
| `analysis.completed` / `failed` / `cancelled` | fim | `{message?}` |

### 2. SSE lendo do banco, sem Redis pub/sub
- `GET /api/v1/analyses/{id}/events` é um stream SSE (`text/event-stream`)
  com escopo do dono (404 para análise alheia).
- Ao conectar, envia os eventos com `sequence` maior que o cabeçalho
  `Last-Event-ID` (ou todos). Depois **consulta o banco a cada 1 segundo**
  buscando eventos novos, usando o índice único `(analysis_id, sequence)`.
- O `id` de cada mensagem SSE é o `sequence`: o navegador reconecta sozinho
  do ponto exato, sem perder nem repetir eventos.
- Comentário de *heartbeat* a cada 15 s; quando a análise termina, envia o
  que falta e fecha o stream. Limite de duração por conexão (padrão 30 min,
  configurável); o navegador reconecta e continua.
- **Por que sem Redis:** com um processo só, o pub/sub não traz ganho e
  acrescenta um segundo caminho a manter em sincronia. A consulta por
  segundo é barata (uma leitura indexada por conexão aberta). O Redis volta
  a ser avaliado quando houver vários processos da API (Fase 7, desempenho).

### 3. Cliente SSE no frontend
- `EventSource` nativo, na mesma origem (o Next.js repassa `/api/v1`).
- A cada evento, a tela atualiza a linha do tempo e recarrega o detalhe da
  análise (que traz os resultados). O *polling* atual de 2 s fica só como
  **plano B**: entra se o stream falhar e sai quando ele volta.
- Se o stream for recusado por sessão expirada, o cliente renova a sessão
  pelo fluxo de refresh que já existe e reconecta.

### 4. Conversas (chat que inicia análises)
- Tabelas **`conversations`** (`project_id`, `user_id`, `title`, datas) e
  **`messages`** (`conversation_id`, `content`, `dataset_id`, `analysis_id`,
  `created_at`). Escopo do dono em todas as consultas.
- Cada mensagem da pessoa **inicia uma análise** do dataset escolhido no
  painel de contexto, com o tipo escolhido e a mensagem como pergunta
  (mesmas regras de hoje: sem LLM, a pergunta não é aceita e a mensagem
  inicia o plano fixo do tipo, com aviso).
- **A "resposta" no chat é a própria análise:** um cartão com o status ao
  vivo, o resumo conferido do relatório e o link para os resultados. Não há
  conversa livre com o LLM: tudo que aparece no chat vem de resultados
  calculados, o que mantém a regra "o LLM não inventa números".
- O título da conversa é o começo da primeira mensagem.

### 5. Workspace (`/projects/[id]/workspace`)
- Três áreas: **conversas e chat**; **contexto** (dataset escolhido, com
  linhas, colunas e tipos do perfil); **execução** (plano e linha do tempo
  da análise selecionada no chat).
- Abaixo do breakpoint `lg`, as áreas viram abas (`ui-architecture.md`).

### 6. Plano e linha do tempo (5.5)
- **AnalysisPlan:** passos organizados em colunas por profundidade de
  dependência (passos sem dependência na primeira coluna, e assim por diante),
  com linhas indicando de quem cada passo depende. Feito com CSS e SVG
  simples; sem biblioteca de grafos.
- **AgentExecutionTimeline:** reconstruída dos eventos (ao vivo ou depois),
  com horário, agente, duração e resultado de cada passo.

### 7. Resultados em abas (5.7, simplificado)
A página da análise ganha abas **só para conteúdo que existe**: Report,
Steps, Charts, Plan & timeline. Abas para PDF, modelos e visualizações
salvas dependem da Fase 6 e não aparecem vazias.

### 8. Monitoramento dos agentes (5.9) e histórico (5.10)
- **`/agents`:** para cada agente, números reais das tarefas da pessoa:
  passos executados, taxa de sucesso, duração média e mediana (das datas
  gravadas) e as ferramentas que ele usa (do registro). Sem métricas de
  tokens ou custo, que não são medidas.
- **`/history`:** todas as análises com filtros (projeto, dataset, tipo e
  status) e **comparação de duas análises** lado a lado pelos destaques do
  relatório.

### 9. Fora desta fase
- **Aprovação de tarefas na interface (5.6):** a ADR-0016 trocou a aprovação
  humana de treinos por limites de memória e tempo. Pausar o motor esperando
  uma pessoa exige retomar análises depois de reinícios, o que o motor
  simples não faz. Fica para quando houver um caso real de ação que precise
  de aprovação (por exemplo, gravar uma nova versão do dataset).
- **ChartContainer com Plotly lazy (5.8):** já entregue na Fase 4.

### 10. Entrega
Ramos em sequência, cada um com testes e mesclado na `develop`:
`feature/analysis-events` → `feature/event-stream` → `feature/conversations`
→ `feature/workspace` → `feature/execution-views` → `feature/agent-monitoring`
→ `feature/history`.

## Alternativas consideradas
- **Redis pub/sub como na ADR-0009:** entrega mais rápida que 1 s, mas sem
  ganho com um processo só, e com dois caminhos para manter em sincronia.
- **WebSocket:** comunicação nos dois sentidos sem necessidade; o SSE
  reconecta sozinho e passa pelo proxy do Next.js como uma requisição comum.
- **Continuar só com polling:** não dá a ordem nem a duração dos passos, nem
  reconstrói a linha do tempo depois.
- **Chat livre com o LLM:** respostas sem ligação com resultados calculados
  poderiam conter números inventados; o chat que inicia análises evita isso.

## Consequências
- Dois novos tipos de dado no banco (eventos e conversas), com migrations e
  limpeza em cascata junto da análise ou do projeto.
- Eventos chegam até 1 s depois de acontecerem.
- Cada stream aberto ocupa uma conexão HTTP longa na API; a duração máxima
  e o heartbeat evitam conexões esquecidas.
- Proxies que acumulam respostas podem atrasar o SSE; a resposta envia
  `Cache-Control: no-cache` e `X-Accel-Buffering: no`, e o polling continua
  como plano B.
- A aprovação de tarefas continua fora do produto até existir uma ação que
  a justifique.
