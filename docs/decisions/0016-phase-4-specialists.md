# ADR-0016 — Especialistas da Fase 4 com o motor simples

- **Status:** Aceita (aprovada pelo dono do projeto em 2026-12-20)
- **Data:** 2026-12-20

## Contexto
A Fase 4 completa a equipe de agentes: Statistician, Anomaly Detection, ML
Engineer, Visualization e Report (backlog, itens 4.1 a 4.12). O motor da
Fase 3 (ADR-0015) roda tarefas em sequência numa thread da API, e a própria
ADR-0015 pediu uma nova decisão antes de incluir trabalho pesado.

O que muda em relação à Fase 3:

- **Treino de modelos e detecção de anomalias com Isolation Forest/LOF**
  podem levar minutos e usar muita memória. Uma thread não pode ser
  interrompida à força: uma tarefa travada prenderia a API.
- **Novas bibliotecas:** SciPy (testes estatísticos) e scikit-learn
  (anomalias e modelos). Gráficos precisam de uma biblioteca no frontend.
- **O plano original** (ADR-0004, 0010, 0011, 0013) prevê worker separado
  com fila no PostgreSQL, Plotly também no Python, XGBoost, registro de
  modelos com arquivos joblib e aprovação humana de treinos caros.

O dono do projeto está aprendendo e prefere a solução mais simples que seja
correta e segura.

## Decisão

### 1. Execução: o mesmo motor, com processo separado para o que é pesado
- O motor da Fase 3 continua: `BackgroundTasks`, tarefas em sequência,
  falha parcial, cancelamento entre tarefas. **Sem worker nem fila nesta
  fase.**
- `ToolSpec` ganha `heavy: bool`. Uma ferramenta pesada roda num **processo
  filho** (`multiprocessing`, contexto `spawn`), que recebe o caminho do
  Parquet já verificado e os parâmetros validados, e devolve o `ToolResult`.
- O filho aplica `resource.setrlimit` de memória (padrão 2 GB) e o pai
  espera até um tempo limite (padrão 300 s). Estourou: o processo é
  **encerrado** (`kill`), e a tarefa falha com uma mensagem clara, sem
  derrubar a API.
- No máximo **um** processo pesado por vez em toda a API (um semáforo).
  Os limites são configuráveis (`HEAVY_TOOL_MEMORY_MB`,
  `HEAVY_TOOL_TIMEOUT_SECONDS`).
- Ferramentas pesadas trabalham com uma **amostra aleatória fixa**
  (semente fixa) de no máximo 100.000 linhas, configurável. Quando há
  amostragem, uma nota no resultado diz quantas linhas foram usadas.

### 2. Novos tipos de análise (alinhados à ADR-0006)
`statistical`, `anomaly_detection` e `machine_learning`, cada um com
template determinístico. `machine_learning` exige uma **coluna-alvo** no
pedido (`target_column`); sem ela, o template faz clusterização. Com LLM, o
Orchestrator pode combinar ferramentas de todos os agentes, como hoje. O
tipo `full` fica para quando o workspace da Fase 5 existir.

### 3. Statistician (SciPy)
Testes escolhidos por regras fixas, nunca pelo LLM: comparação de dois
grupos (t de Welch ou Mann-Whitney), de vários grupos (ANOVA ou
Kruskal-Wallis), associação entre categorias (qui-quadrado) e
significância de correlação. Cada teste informa os pressupostos verificados
(normalidade com Shapiro-Wilk numa amostra de até 5.000 valores,
homogeneidade de variâncias com Levene, tamanho mínimo de amostra), o
tamanho de efeito (d de Cohen, eta², V de Cramér) e o valor-p.

### 4. Anomaly Detection
IQR e Z-score robusto (mediana e MAD) como ferramentas leves; Isolation
Forest e LOF como pesadas. Cada anomalia vem com severidade e as colunas
que mais a explicam. **Ficam para depois:** DBSCAN e anomalias em séries
temporais.

### 5. ML Engineer (scikit-learn)
- Detecta o problema pela coluna-alvo (classificação ou regressão), monta
  `Pipeline` com `ColumnTransformer` (imputação, escala, one-hot), separa
  treino e teste (estratificado na classificação; temporal quando houver
  coluna de data escolhida), compara com um **baseline** (`Dummy*`) e usa
  validação cruzada de 5 partes.
- Algoritmos: regressão linear/logística, Random Forest e
  `HistGradientBoosting` (desempenho comparável ao XGBoost, sem dependência
  nova). Clusterização com K-Means, escolhendo k pela silhueta.
- A comparação mostra métrica, desvio entre partes da validação, tempo de
  treino e se o modelo supera o baseline.
- **Ficam para a Fase 6:** XGBoost, salvar modelos (joblib) e previsões.
  Não salvar modelos nesta fase evita carregar arquivos `pickle`, que
  executam código ao serem abertos.
- **Sem aprovação humana de treinos:** os limites do item 1 já impedem
  treinos que travem o servidor.

### 6. Visualization (substitui parte da ADR-0010)
- `ToolResult` ganha `charts`: uma **especificação própria e pequena**,
  validada por Pydantic: tipo (`histogram`, `bar`, `line`, `scatter`,
  `box`, `heatmap`), título, rótulos dos eixos e séries com os dados já
  calculados. Gráficos de dispersão com mais de 2.000 pontos são
  amostrados, com nota.
- O frontend converte essa especificação em Plotly
  (`plotly.js-cartesian-dist-min`, carregado só quando há gráfico), aplica o
  tema e mostra uma tabela alternativa com os mesmos dados.
- **Plotly no Python não é usado**: a especificação própria é mais fácil de
  ler, de validar e de testar, e nenhum estilo vem do backend.

### 7. Report Agent (aplica a ADR-0013 de forma reduzida)
- Ao fim da análise, um relatório é montado **deterministicamente** a partir
  dos resultados (principais números de cada tarefa) e salvo em
  `analyses.report` (JSON).
- Com LLM, o Report Agent escreve um resumo executivo. **Todo número do
  texto é conferido** contra os valores dos resultados (com tolerância de
  arredondamento). Número sem origem: o texto é rejeitado e pedido de novo
  uma vez; se falhar de novo, o relatório fica só com os dados.
- Exportação em PDF e CSV continua na Fase 6.

### 8. Interface
A página da análise mostra os gráficos de cada tarefa e o relatório no
topo. O formulário ganha os novos tipos e, para `machine_learning`, a
escolha da coluna-alvo. O workspace com chat e eventos ao vivo continua na
Fase 5.

### 9. Entrega
Ramos em sequência, cada um com testes e mesclado na `develop`:
`feature/heavy-tools` → `feature/statistics-tools` →
`feature/anomaly-detection` → `feature/ml-engine` → `feature/charts` →
`feature/report-agent` → `feature/specialists-ui`.

## Alternativas consideradas
- **Worker separado com fila no PostgreSQL (ADR-0004):** isola melhor e
  escala para vários usuários, mas acrescenta um serviço, uma tabela de jobs
  e um protocolo de entrega. O processo filho com limites resolve o risco
  real desta fase (travar a API) com muito menos código. Volta a ser
  avaliado na Fase 7 (desempenho).
- **`ProcessPoolExecutor` (ADR-0011):** o tempo limite do executor não
  encerra o processo filho travado; um `Process` por tarefa permite `kill`.
- **XGBoost agora:** mais uma dependência nativa sem ganho claro sobre o
  `HistGradientBoosting` do scikit-learn.
- **Figuras Plotly geradas no Python (ADR-0010):** mais uma dependência e um
  JSON grande e difícil de validar.

## Consequências
- Uma análise com ferramenta pesada espera a anterior terminar (um processo
  pesado por vez). Para um usuário por vez, isso é aceitável.
- `spawn` acrescenta cerca de 1 s por tarefa pesada (o processo novo importa
  pandas e scikit-learn).
- `resource.setrlimit` só existe em Linux e macOS. No Docker (alvo da
  ADR-0002) funciona; em Windows sem Docker, o limite de memória não se
  aplica, mas o tempo limite sim.
- Dependências novas: `scipy` e `scikit-learn` no backend;
  `plotly.js-cartesian-dist-min` no frontend (cerca de 1 MB, baixado só nas
  telas com gráfico).
- Custo de LLM: uma chamada a mais por análise (resumo executivo), além das
  interpretações que já existem por tarefa.
- A ADR-0011 passa a valer na forma do item 1; a ADR-0010 é substituída na
  parte de geração de figuras; a ADR-0013 vale sem a exportação nesta fase.
