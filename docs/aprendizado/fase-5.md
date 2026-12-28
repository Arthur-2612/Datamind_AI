# Fase 5 — A experiência de execução

Até a Fase 4, a análise era uma "caixa preta" que a tela consultava a cada
2 segundos: dava para ver o estado atual, mas não **quando** cada passo
começou, quanto durou nem a ordem dos acontecimentos. Nesta fase a análise
ficou visível enquanto roda:

| O quê | Para quê | Onde |
|---|---|---|
| **Eventos da análise** | um diário do que aconteceu, em ordem | `backend/app/analysis/events.py` |
| **SSE** (eventos ao vivo) | a tela recebe cada evento sem perguntar | `backend/app/analysis/stream.py`, `frontend/src/features/analyses/events.ts` |
| **Conversas e workspace** | perguntar sobre um dataset e acompanhar a resposta | `backend/app/services/conversations.py`, `frontend/src/features/conversations/` |
| **Plano em grafo e linha do tempo** | ver de quem cada passo depende e quanto cada um levou | `frontend/src/features/analyses/plan-layout.ts`, `timeline.ts` |
| **Monitoramento dos agentes** | números reais de cada especialista | `backend/app/services/agents.py`, `frontend/src/features/agents/` |
| **Histórico e comparação** | achar análises antigas e comparar duas | `backend/app/services/analyses.py`, `frontend/src/features/history/` |

A decisão de arquitetura está em
`docs/decisions/0017-phase-5-execution-experience.md`. A regra de sempre
continua: **o LLM não inventa números**. Até o chat respeita isso: a
"resposta" a uma mensagem é uma análise calculada pelo Python, não um texto
livre do modelo.

---

## 1. Um diário da análise (`analysis_events`)

Cada mudança importante vira uma linha na tabela `analysis_events`:

```
sequence  event_type           task_key  payload
1         analysis.planning    -         {}
2         analysis.planned     -         {planner, tasks: [...]}
3         task.started         t1        {agent, title}
4         task.completed       t1        {duration_ms: 7}
...
9         analysis.completed   -         {}
```

Dois detalhes deixam esse diário confiável:

- **Mesma transação.** O evento é gravado junto com a mudança que ele
  descreve (por exemplo, a tarefa virar "completed"). Se uma das duas falhar,
  nenhuma fica gravada. Assim o diário nunca diz algo que o banco não tem.
- **Número em sequência por análise** (`sequence`), protegido por uma
  restrição `UNIQUE (analysis_id, sequence)`. É ele que permite pedir "me
  mande o que veio depois do evento 4".

A duração (`duration_ms`) é medida pelo servidor no momento em que o passo
termina. A tela só mostra esse número; não estima nada.

---

## 2. Eventos ao vivo com SSE

**SSE** (*Server-Sent Events*) é uma resposta HTTP que **não termina**: o
servidor vai escrevendo mensagens nela, e o navegador entrega cada uma ao
JavaScript assim que chega.

```
navegador                               servidor
GET /api/v1/analyses/{id}/events  ───▶
                                  ◀───  retry: 3000
                                  ◀───  id: 1 / event: analysis.planning / data: {...}
                                  ◀───  id: 2 / event: analysis.planned  / data: {...}
                                  ◀───  : heartbeat          (a cada 15 s sem eventos)
                                  ◀───  id: 9 / event: analysis.completed
                                        (o servidor fecha: a análise terminou)
```

- **Do lado do servidor** (`stream.py`), um laço consulta o banco a cada 1
  segundo e envia os eventos novos. A ADR escolheu consultar o banco em vez de
  Redis pub/sub porque há um processo só: é mais simples e não perde nada.
- **Reconexão sem perder nada.** O navegador (`EventSource`) reconecta
  sozinho se a conexão cair e manda o cabeçalho `Last-Event-ID` com o último
  número recebido. O servidor continua dali.
- **Heartbeat.** Uma linha começando com `:` é um comentário que o navegador
  ignora. Ela existe só para proxies não acharem que a conexão morreu.
- **Plano B.** Se o stream não funcionar, a tela volta a consultar a
  análise a cada 2 segundos (*polling*). O indicador no topo da página diz
  qual dos dois está valendo: "Live updates" ou "Checking for updates every
  2 seconds".

### Duas lições desta fase

**1. Compressão atrasa tudo.** Na primeira versão, os eventos chegavam todos
juntos no fim da análise. O servidor do Next.js comprimia a resposta (gzip),
e a compressão espera juntar dados antes de enviar. A correção foi o
cabeçalho `Cache-Control: no-cache, no-transform` ("não mexa nesta
resposta"). Um teste E2E confere que a resposta não vem comprimida.

**2. Recarregar a página não pode deslogar ninguém.** Ao recarregar, o
navegador interrompe o `EventSource`, e isso dispara o mesmo erro de "o
servidor recusou a conexão". A primeira versão reagia renovando a sessão
(refresh). O pedido de renovação chegava ao servidor, que trocava o token e
invalidava o antigo, mas a página já estava fechando e **não guardava o novo
cookie**. Resultado: a página recarregada tinha um token inválido, e a pessoa
era mandada para o login.

A investigação seguiu os passos do método científico:

1. O teste E2E falhava só às vezes, e só com a suíte inteira rodando.
2. Registrando as respostas `401`, apareceu o código `invalid_session`: a
   sessão tinha sido invalidada pelo servidor.
3. No banco, a sessão tinha sido **trocada** exatamente no segundo do
   `page.reload()`.

A correção (`events.ts`): em vez de renovar a sessão às cegas, fazemos uma
consulta comum à API. O cliente da API só renova a sessão se o servidor
responder que o token expirou. Durante o recarregamento, essa consulta é
cancelada e nada é trocado. Depois da correção, a suíte passou dezenas de
vezes seguidas.

---

## 3. Conversas e o workspace

O workspace (`/projects/{id}/workspace`) tem três áreas:

```
┌────────────────────────────────┬──────────────────┐
│ Chat                           │ Execution        │
│  conversa ▾  [New conversation]│  linha do tempo  │
│                                │  plano           │
│        "Qual o preço médio?"   │                  │
│  ┌ Exploratory analysis ┐      ├──────────────────┤
│  │ Completed, 7 of 7    │      │ Dataset          │
│  │ Rows 4   Columns 3   │      │  linhas, colunas │
│  └──────────────────────┘      │  e tipos         │
│  [ caixa de mensagem ]         │                  │
└────────────────────────────────┴──────────────────┘
```

- **Cada mensagem inicia uma análise.** Com um LLM configurado, o texto vira
  a pergunta que o planejador lê; sem LLM, a análise segue o plano fixo do
  tipo e o texto fica guardado como nota. Não há "conversa livre" com o
  modelo: tudo que aparece no chat vem de resultados calculados.
- **A primeira mensagem dá o título** à conversa (os primeiros 80
  caracteres, cortados numa palavra).
- **Telas pequenas.** Abaixo de 1024 px (`lg`), as três áreas viram abas. O
  hook `useMediaQuery` (`frontend/src/lib/use-media-query.ts`) pergunta ao
  navegador a largura da tela com `useSyncExternalStore`, o jeito do React de
  ler um valor que vive fora dele.

---

## 4. O plano como grafo (`plan-layout.ts`)

Cada passo vai para uma **coluna** conforme a profundidade das suas
dependências (exemplo ilustrativo):

```
coluna 0              coluna 1
(sem dependências)    (depende de alguém da coluna 0)
┌──────────────┐      ┌─────────────────────┐
│ 1. Column    │─────▶│ 4. Summary          │
│    overview  │  ┌──▶│    statistics       │
└──────────────┘  │   └─────────────────────┘
┌──────────────┐  │
│ 2. Missing   │──┘
│    values    │
└──────────────┘
```

A regra é recursiva: `profundidade(passo) = 0` se ele não depende de
ninguém; senão `1 + maior profundidade entre as dependências`. Os
resultados ficam guardados num `Map` (memorização) para não recalcular.

Como os cartões têm **tamanho fixo**, a posição de cada um é uma conta
simples (`x = coluna × (largura + espaço)`), sem medir nada na tela. As
linhas são curvas SVG (`C`, curva de Bézier) do lado direito de um cartão
ao lado esquerdo do outro.

Acessibilidade: as linhas são só desenho (`aria-hidden`). Para leitores de
tela, cada cartão diz em texto "after steps 1, 2".

---

## 5. A linha do tempo (`timeline.ts`)

`buildTimeline(tasks, events)` monta uma linha por passo com início, fim,
duração e resultado:

- Os horários vêm dos eventos `task.started` e `task.completed`/`failed`/
  `skipped`. Se os eventos não chegaram (plano B), usa as datas gravadas na
  própria tarefa.
- A duração é a medida pelo servidor (`duration_ms`).
- `barGeometry` converte início e fim em porcentagens do tempo total, para
  desenhar as barras no mesmo eixo. Um passo muito rápido ganha largura
  mínima de 1% para continuar visível.

---

## 6. Resultados em abas

A página da análise ganhou abas **só para o que existe**: Report (quando há
relatório), Steps, Charts (quando algum passo tem gráfico) e Plan &
timeline. Enquanto a pessoa não escolhe uma aba, a primeira disponível
fica aberta; quando o relatório fica pronto, ele vira a aba inicial.

---

## 7. Monitoramento dos agentes (`services/agents.py`)

Uma única consulta SQL agrupa as tarefas da pessoa por agente:

```python
select(
    AnalysisTask.agent,
    func.count().filter(AnalysisTask.status == "completed"),   # concluídas
    func.avg(duration).filter(timed),                          # média
    func.percentile_cont(0.5).within_group(duration),          # mediana
    ...
).group_by(AnalysisTask.agent)
```

- `count().filter(...)` conta só as linhas que passam no filtro, tudo numa
  consulta só.
- `percentile_cont(0.5)` é a **mediana**, calculada pelo PostgreSQL.
- A duração vem de `finished_at - started_at` de cada tarefa.
- **`None` não é zero.** Um agente que nunca rodou aparece como "Not run
  yet". Mostrar "0 ms" ou "0%" seria inventar uma medida.

---

## 8. Histórico e comparação

- `GET /api/v1/analyses` aceita filtros (`project_id`, `dataset_id`,
  `analysis_type`, `status`) e páginas (`limit`, até 200, e `offset`). Os
  filtros só **estreitam** a consulta de sempre, que já filtra pelo dono: um
  id de projeto de outra pessoa não encontra nada.
- A ordem tem desempate pelo `id`: com duas análises criadas no mesmo
  instante, a ordem continua a mesma entre as páginas.
- A **comparação** (`history/compare.ts`) alinha os fatos dos dois
  relatórios pela dupla "passo + rótulo". Nenhum número novo é calculado: a
  tela só mostra os valores lado a lado e põe em negrito os que diferem.

---

## 9. O que mudou na tela

- Página do projeto: botão **Open workspace**.
- **Workspace** com chat, contexto do dataset e execução ao vivo.
- Página da análise em **abas**, com o plano em grafo e a linha do tempo.
- **AI agents** e **History** liberados no menu lateral.

---

## 10. Testes desta fase

- **Ordem dos eventos:** os testes de integração conferem a lista exata de
  eventos de uma análise com passo pulado, de uma cancelada e de uma
  interrompida por reinício.
- **SSE:** replay a partir de `Last-Event-ID`, heartbeat com limite de tempo
  e privacidade (outra pessoa recebe 404).
- **Durações conhecidas:** o teste do monitoramento grava durações de 100,
  200, 300 e 600 ms e confere média (300) e mediana (250).
- **Lógica pura sem tela:** `layoutPlan`, `buildTimeline`, `barGeometry` e
  `compareReports` são funções comuns, testadas com dados pequenos.
- **E2E:** workspace de ponta a ponta (inclusive em tamanho de celular),
  plano e linha do tempo, monitoramento e histórico com comparação, todos
  com verificação de acessibilidade (axe).
- **Teste instável é bug até prova em contrário.** As duas falhas
  intermitentes desta fase eram problemas reais: o logout ao recarregar
  (seção 2) e o axe medindo um aviso (toast) no meio da animação de saída.

---

## 11. Exercícios para fixar

1. Abra uma análise, vá em **Plan & timeline** e encontre um passo da
   coluna 1. De quais passos ele depende? Confira em `plan.py` (backend).
2. Em `plan-layout.ts`, o que acontece com `depthOf` se dois passos
   dependerem um do outro (um ciclo)? Por que o código precisa do `visiting`?
3. Com a análise rodando, abra o DevTools do navegador → Network → o pedido
   `events`. Veja as mensagens chegando uma a uma.
4. No monitoramento, por que a taxa de sucesso usa `concluídas / (concluídas
   + falhas)` e deixa de fora as puladas (`skipped`)?

---

## Glossário da fase

- **SSE (Server-Sent Events):** resposta HTTP que fica aberta e recebe
  mensagens do servidor.
- **EventSource:** o objeto do navegador que abre e reconecta um stream SSE.
- **Last-Event-ID:** cabeçalho com o último evento recebido; permite
  continuar de onde parou.
- **Heartbeat:** mensagem vazia periódica para manter a conexão viva.
- **Polling:** perguntar ao servidor de tempos em tempos.
- **Transação:** conjunto de gravações que acontece por inteiro ou não acontece.
- **Grafo de dependências:** passos (nós) ligados por "precisa de" (arestas).
- **Memorização:** guardar o resultado de uma conta para não refazê-la.
- **Mediana:** o valor do meio quando os números estão em ordem.
- **Paginação (limit/offset):** buscar uma lista em pedaços.
- **Teste instável (flaky):** teste que às vezes passa e às vezes falha sem
  mudança no código.
