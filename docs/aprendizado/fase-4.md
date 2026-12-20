# Fase 4 — Especialistas em ciência de dados

Na Fase 3 o sistema aprendeu a analisar: um plano, ferramentas Python e
agentes que explicam. Nesta fase chegaram os **especialistas**:

| Agente | O que faz | Arquivo |
|---|---|---|
| **Statistician** | testes de hipótese (os grupos são diferentes? as colunas estão relacionadas?) | `tools/statistician.py` |
| **Anomaly detector** | encontra linhas estranhas e diz quão estranhas e por quê | `tools/anomaly_detector.py` |
| **ML engineer** | treina e compara modelos que preveem uma coluna, ou procura grupos | `tools/ml_engineer.py` |
| **Report agent** | escreve o resumo final, com cada número conferido | `analysis/report.py` |

Além disso, os resultados ganharam **gráficos**.

A decisão de arquitetura está em
`docs/decisions/0016-phase-4-specialists.md`. A regra da Fase 3 continua
valendo: **o LLM não faz contas**. Tudo que é número vem do Python.

---

## 1. Ferramentas pesadas rodam em outro processo (`analysis/heavy.py`)

Treinar uma Random Forest pode levar minutos e usar muita memória. Na Fase 3
as ferramentas rodavam numa *thread*, e uma thread **não pode ser parada à
força**: se travasse, prenderia a API.

A solução foi rodar as ferramentas pesadas num **processo filho**:

```
API (processo principal)                 Processo filho
─────────────────────────                ──────────────────────────────
run_heavy(...)  ── inicia ─────────────▶ lê o Parquet
     │                                   tira uma amostra (se grande)
     │                                   limita a memória (RLIMIT_AS)
     │ espera até o tempo limite         roda a ferramenta
     │ ◀──────── resultado pelo "cano" ── envia ("ok", resultado)
     ▼
passou do tempo? → mata o processo filho e marca a tarefa como falha
```

Os três limites ficam no `.env` (veja `.env.example`):

- `HEAVY_TOOL_MEMORY_MB`: memória extra que o filho pode usar.
- `HEAVY_TOOL_TIMEOUT_SECONDS`: tempo máximo; depois disso o filho é morto.
- `HEAVY_TOOL_MAX_ROWS`: acima disso, usa uma **amostra aleatória com
  semente fixa** (`SAMPLE_SEED = 42`), para o resultado ser repetível.

Um processo pesado de cada vez (um `threading.Semaphore`) evita que várias
análises juntas esgotem a máquina.

**Uma lição desta fase:** a primeira versão aplicava o limite de memória
*antes* de ler o Parquet. O leitor (PyArrow) cria várias threads e cada uma
reserva memória virtual, então ele falhava com "Failed to launch worker
thread". A ordem certa é: ler → limitar → calcular com uma thread só
(`threadpool_limits(1)`). O teste `test_reading_happens_before_the_memory_limit`
garante que o erro não volta.

---

## 2. Statistician: testes de hipótese (`tools/statistician.py`)

Um **teste de hipótese** responde: "essa diferença que vejo nos dados pode
ter aparecido só por acaso?". O resultado principal é o **valor-p**:

- valor-p **pequeno** (menor que 0,05) → difícil ser acaso → "Significant at 0.05: Yes";
- valor-p **grande** → os dados não mostram diferença clara.

Mas "significativo" não quer dizer "importante". Com muitos dados, diferenças
minúsculas viram significativas. Por isso cada teste também mostra o
**tamanho de efeito** (d de Cohen, eta², V de Cramér, r), com uma palavra:
`negligible`, `small`, `medium` ou `large`.

### O teste certo depende dos dados

A ferramenta `compare_groups` escolhe o teste sozinha, olhando os
**pressupostos**:

```
Os grupos parecem normais (Shapiro-Wilk) ou têm 30+ valores?
├── sim → compara médias
│         2 grupos: teste t de Welch
│         3+ grupos: ANOVA (se as variâncias forem parecidas, Levene)
└── não → compara postos (ranks), que não exigem normalidade
          2 grupos: Mann-Whitney
          3+ grupos: Kruskal-Wallis
```

As notas do resultado dizem qual caminho foi seguido e por quê. As outras
ferramentas são `normality_test`, `association_test` (qui-quadrado ou Fisher
entre duas categorias) e `correlation_test` (Pearson ou Spearman, com
valor-p).

---

## 3. Anomaly detector (`tools/anomaly_detector.py`)

Uma **anomalia** é um valor ou linha muito diferente do resto. Há métodos
simples, que olham uma coluna por vez, e métodos de modelo, que olham várias
colunas juntas:

| Método | Ideia | Pesado? |
|---|---|---|
| **IQR** | fora de Q1 − 1,5·IQR ou Q3 + 1,5·IQR (o "bigode" do boxplot) | não |
| **Z-score robusto** | distância da mediana medida em MAD (não se deixa enganar pela própria anomalia) | não |
| **Isolation Forest** | linhas estranhas são isoladas com poucos "cortes" aleatórios | sim |
| **LOF** | a linha está numa região bem menos densa que a dos vizinhos? | sim |

Cada linha marcada vem com **severidade** (`high` ou `medium`) e com as
**colunas que mais a explicam** ("preco (z = 9.3)"). O número da linha
(`Row`) começa em 1, como numa planilha.

Nos métodos de modelo, um gráfico mostra as linhas típicas e as incomuns em
cores diferentes. As incomuns nunca entram na amostra do gráfico: elas
aparecem todas, porque são o motivo do gráfico.

---

## 4. ML engineer: modelos de verdade (`tools/ml_engineer.py`)

Ao escolher **Machine learning**, a pessoa pode indicar uma **coluna a
prever** (o *alvo*). O servidor confere se ela existe e é número ou
categoria; se não, responde 422 `invalid_target`.

### Com alvo: `train_models`

1. **Tipo do problema.** Número com muitos valores → **regressão** (prever
   um valor). Categoria, ou número com poucos valores → **classificação**
   (prever uma classe).
2. **Escolha das colunas.** Datas, identificadores (quase um valor por
   linha) e colunas constantes ficam de fora, com nota.
3. **Treino e teste.** 80% das linhas treinam, 20% ficam guardadas para o
   teste final. Na classificação a divisão é **estratificada** (mantém a
   proporção das classes). Com uma coluna de data, a divisão segue o
   tempo: treina no passado, testa no mais recente.
4. **Comparação.** Quatro modelos, do mais simples ao mais complexo:
   *baseline* (chuta a média ou a classe mais comum), regressão
   linear/logística, Random Forest e Gradient Boosting. Cada um passa por
   **validação cruzada em 5 partes** no conjunto de treino.
5. **Recomendação.** Só conta quem **vence o baseline**. Entre esses, fica o
   de melhor nota, **mas** um modelo mais simples ganha se estiver dentro de
   um desvio padrão do melhor: a diferença é menor que a variação natural
   entre as partes.
6. **Importância das colunas.** *Permutation importance*: embaralha uma
   coluna e mede quanto a nota cai. Importância não é causa.

Se nenhum modelo vence o baseline, o resultado diz isso com todas as
letras: as outras colunas não preveem o alvo.

### Sem alvo: `clustering`

Procura **grupos de linhas parecidas** com K-Means, testando de 2 a 8
grupos e escolhendo pelo **silhouette** (de −1 a 1; maior = grupos mais
separados). Abaixo de 0,25 o resultado avisa que os grupos são fracos.

### O que ficou para depois (ADR-0016)

XGBoost, salvar modelos em arquivo (joblib) e fazer previsões com eles ficam
para a Fase 6. DBSCAN e anomalias em séries temporais também ficaram para
depois.

---

## 5. Gráficos sem Python desenhando nada

O backend não desenha gráficos. Ele **descreve** o gráfico com números já
calculados (`analysis/results.py`, classe `Chart`):

```json
{
  "kind": "bar",
  "title": "Most common values of cor",
  "x_label": "cor",
  "y_label": "Rows",
  "series": [{ "name": "Rows", "x": ["azul", "verde"], "y": [60, 60] }]
}
```

Os tipos são `histogram`, `bar`, `line`, `scatter`, `box` e `heatmap`. O
Pydantic valida o formato (por exemplo, `x` e `y` do mesmo tamanho). Os
atalhos que montam cada tipo estão em `analysis/charts.py`. Gráficos de
dispersão com mais de 2.000 pontos usam uma amostra, com nota.

No frontend:

- `chart-spec.ts` traduz a especificação para o Plotly. São funções puras,
  fáceis de testar.
- `chart-view.tsx` baixa o Plotly **só quando há gráfico** (`import()`
  dinâmico; ele tem cerca de 1 MB), aplica as cores do tema e mostra um
  esqueleto enquanto carrega.
- Embaixo de cada gráfico, **"Chart data as a table"** mostra os mesmos
  números. Isso serve para leitores de tela e para conferir valores.
- As cores das séries são tokens (`--chart-1` a `--chart-5` em
  `tokens.css`), com contraste mínimo de 3:1 conferido por teste.

---

## 6. Report agent: resumo com números conferidos (`analysis/report.py`)

Ao fim de cada análise concluída, o servidor monta um relatório:

1. **Destaques** (sempre, sem LLM): os principais fatos de cada etapa e a
   lista de etapas que falharam ou foram puladas.
2. **Resumo executivo** (só com LLM): o Report agent escreve 3 a 6 frases.

O resumo passa por uma **conferência de números** antes de ser aceito:

```
texto do LLM ──▶ acha todos os números ("1,234", "0.81", "46%")
                     │
                     ▼
      cada um bate com algum número dos resultados,
      arredondado como está escrito (ou em %)?
          ├── sim, todos → resumo aceito
          └── não → pede de novo, dizendo quais números não existem
                        └── falhou de novo → relatório só com os destaques
```

Inteiros pequenos (até 10) ficam liberados, porque frases como "3 grupos"
são comuns. Essa conferência é o que permite mostrar na tela: *"Every number
was checked against the results."*

O relatório é salvo na coluna `analyses.report` (migration 0008) e aparece
no topo da página da análise.

---

## 7. O que mudou na tela

- Três tipos novos no formulário: **Statistical tests**, **Anomaly
  detection** e **Machine learning**.
- Em Machine learning aparece **Column to predict**, só com colunas de
  número ou categoria. "None: find groups" faz agrupamento.
- A página da análise mostra o **Report** acima dos passos e os gráficos
  dentro de cada passo.
- Números muito pequenos (como valores-p de 1e-58) aparecem em notação
  científica, em vez de uma fila de zeros.

---

## 8. Testes desta fase

- **Valores conferidos à mão:** os testes do Statistician e do Anomaly
  detector usam dados pequenos com resultados calculados no papel (por
  exemplo, quartis de 1 a 19 mais um 100).
- **Relação plantada:** nos testes de ML, `y = 3x + 1` sem ruído precisa dar
  R² = 1 e recomendar a regressão linear; ruído puro não pode vencer o
  baseline; três nuvens de pontos precisam virar três grupos.
- **Conferência do resumo:** um LLM falso devolve primeiro um número
  inventado e depois um resumo correto; o teste confere que o primeiro foi
  recusado e o segundo aceito.
- **E2E:** o Playwright confere que o gráfico é desenhado e que a tabela
  alternativa existe, e roda uma análise de machine learning escolhendo a
  coluna a prever.

---

## 9. Exercícios para fixar

1. Abra uma análise estatística e procure, nas notas, por que foi usada a
   ANOVA ou o Kruskal-Wallis. Volte à seção 2 e siga o caminho da árvore.
2. Em `report.py`, a função `unsupported_numbers` aceitaria o texto
   "a correlação é 0.8" se o resultado for −0,8123? Por quê?
3. Rode uma análise de machine learning com uma coluna que não tem relação
   com as outras. O que acontece com "Recommended model"?
4. Em `chart-spec.ts`, encontre onde o heatmap decide usar uma escala que
   vai de vermelho a azul passando pelo zero.

---

## Glossário da fase

- **Valor-p:** a chance de ver uma diferença pelo menos tão grande se, na
  verdade, não houvesse diferença nenhuma.
- **Tamanho de efeito:** quão grande é a diferença, independentemente da
  quantidade de dados.
- **Pressuposto:** condição que um teste exige (ex.: dados normais).
- **IQR:** distância entre o 1º e o 3º quartis (Q3 − Q1).
- **MAD:** mediana das distâncias até a mediana; uma "dispersão" robusta.
- **Baseline:** o modelo mais bobo possível; todo modelo precisa vencê-lo.
- **Validação cruzada:** treinar e avaliar várias vezes, cada vez com uma
  parte diferente dos dados como teste.
- **Divisão estratificada:** treino e teste com a mesma proporção de classes.
- **Permutation importance:** quanto a nota cai quando embaralhamos uma coluna.
- **Silhouette:** quão bem cada linha se encaixa no próprio grupo e não no vizinho.
- **Processo filho:** programa iniciado por outro, que pode ser encerrado sem
  derrubar o principal.
- **RLIMIT_AS:** limite do sistema operacional para a memória de um processo.
