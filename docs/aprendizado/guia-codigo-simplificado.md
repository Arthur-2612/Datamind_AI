# Lendo o código do DataMind, função por função

O [guia completo](guia-completo.md) mostra **o caminho de um clique**: da tela
até o banco e de volta. Este guia faz outra coisa: senta do seu lado e **lê o
código com você**, linha por linha, nas partes mais importantes.

Ele foi escrito depois da simplificação do código, que dividiu as funções
grandes em funções pequenas com nomes claros. Por isso dá para ler cada função
como se fosse uma receita de bolo.

Como usar:

1. Abra o arquivo indicado no editor, ao lado deste guia.
2. Leia o trecho aqui, depois ache o mesmo trecho no arquivo.
3. No fim de cada parte há um **"Teste você mesmo"**. Tente responder antes de
   olhar a resposta.

Os trechos vêm do projeto, mas alguns foram **encurtados** para caber: `...`
marca um corte, e às vezes tirei os tipos dos parâmetros, comentários e
tratamentos de erro. A versão completa é sempre a do arquivo.

---

## Parte 0 — O truque que vale para o código inteiro

Quase toda função grande do DataMind segue o mesmo formato:

```
função principal          → lista os passos, um por linha
   ├── ajudante 1         → faz o passo 1
   ├── ajudante 2         → faz o passo 2
   └── ajudante 3         → faz o passo 3
```

É como o índice de um livro: a função principal é o índice, e cada ajudante é
um capítulo. **Leia sempre a função principal primeiro.** Só abra um ajudante
quando quiser saber os detalhes daquele passo.

Um ajudante cujo nome começa com `_` (como `_skip`) é **interno**: só é usado
dentro daquele arquivo. Sem `_` (como `train_models`), outros arquivos podem
usar.

---

## Parte 1 — O Python que você vai encontrar

Seis coisas aparecem o tempo todo. Se você entender estas, consegue ler o
backend inteiro.

### 1.1 Tipos nas funções

```python
def known_numbers(results: Iterable[ToolResult]) -> list[float]:
```

Leia assim: "a função `known_numbers` recebe `results` (vários resultados de
ferramenta) e devolve uma lista de números com vírgula (`float`)". Os tipos
não mudam como o Python roda; eles servem para o editor e o `mypy` avisarem
quando você passa a coisa errada.

`str | None` quer dizer "um texto **ou** nada".

### 1.2 `async` e `await`

```python
async def _load_data(storage: LocalStorage, storage_key: str) -> _TaskData:
    ...
    frame = await asyncio.to_thread(pd.read_parquet, path)
```

`await` quer dizer "espere isto terminar, mas enquanto espera, atenda outras
pessoas". É como um garçom que anota o pedido, leva para a cozinha e vai
atender outra mesa em vez de ficar parado na porta da cozinha.

Regra: função `async` é chamada com `await`.

### 1.3 Lista em uma linha (list comprehension)

```python
missing = [name for name in expected if name not in names]
```

É o mesmo que:

```python
missing = []
for name in expected:
    if name not in names:
        missing.append(name)
```

Leia da esquerda para a direita: "o `name`, para cada `name` em `expected`,
se ele não estiver em `names`".

### 1.4 O "morsa" `:=`

```python
if problem := _missing(step.columns, kinds):
    return problem
```

Faz duas coisas de uma vez: guarda o resultado de `_missing(...)` em `problem`
**e** testa se ele existe. É o mesmo que:

```python
problem = _missing(step.columns, kinds)
if problem:
    return problem
```

### 1.5 `match` e `case`

```python
match step:
    case RemoveDuplicateRows():
        return None
    case FillEmpty():
        return _missing([step.column], kinds) or _check_fill(step, kinds[step.column])
```

É um "escolha um caminho". O Python olha o **tipo** de `step` e entra no
`case` que combina. É um `if/elif` mais limpo quando há muitas opções.

### 1.6 `@dataclass`

```python
@dataclass
class _Split:
    x_train: pd.DataFrame
    x_test: pd.DataFrame
    y_train: pd.Series
    y_test: pd.Series
    folds: Any
```

É uma "caixa com etiquetas". Em vez de passar cinco valores soltos de função
em função, passamos uma caixa `split` e pegamos o que precisa:
`split.x_train`, `split.y_test`.

### Teste você mesmo

1. O que significa `-> str | None` numa função?
2. Reescreva sem comprehension: `big = [n for n in numbers if n > 10]`.

<details><summary>Respostas</summary>

1. A função devolve um texto ou `None` (nada).
2. ```python
   big = []
   for n in numbers:
       if n > 10:
           big.append(n)
   ```

</details>

---

## Parte 2 — Ligando o servidor: `backend/app/main.py`

Quando o servidor liga, o Python chama `create_app()`. Leia como uma lista de
tarefas:

```python
def create_app(settings: Settings | None = None) -> FastAPI:
    settings = settings or get_settings()
    configure_logging(settings.log_level, json_output=settings.log_json)

    app = FastAPI(..., lifespan=_lifespan, ...)
    _add_services(app, settings)
    register_error_handlers(app)
    _add_middlewares(app, settings)
    app.state.tracer_provider = configure_telemetry(app, settings)

    app.include_router(health.router)
    app.include_router(
        api_router, prefix=settings.api_prefix, dependencies=[Depends(api_rate_limit)]
    )
    return app
```

Em português:

| Linha | O que faz |
|---|---|
| `settings or get_settings()` | Lê as configurações (do arquivo `.env`). Nos testes, eles passam configurações próprias. |
| `configure_logging` | Prepara os logs, o "diário" do servidor. |
| `FastAPI(...)` | Cria a aplicação vazia. |
| `_add_services` | Cria os objetos que todo pedido usa: banco, Redis, e-mail, disco, LLM. |
| `register_error_handlers` | Todo erro passa a ter o mesmo formato de resposta. |
| `_add_middlewares` | Coloca os "seguranças da porta". |
| `include_router` | Registra os endereços da API (`/api/v1/...`). |

### `_add_services`: as ferramentas da cozinha

```python
def _add_services(app: FastAPI, settings: Settings) -> None:
    engine = create_engine(settings)
    redis = create_redis(settings)
    app.state.settings = settings
    app.state.engine = engine
    app.state.session_factory = create_session_factory(engine)
    app.state.redis = redis
    app.state.rate_limiter = RateLimiter(redis)
    app.state.password_hasher = PasswordHasher(settings)
    ...
```

`app.state` é uma **gaveta** da aplicação. Guardamos ali as coisas que custam
caro para criar (a conexão com o banco, por exemplo) e que todo pedido usa.
Elas são criadas **uma vez só**, quando o servidor liga. Depois, cada rota pega
o que precisa da gaveta.

### `_add_middlewares`: os seguranças da porta

```python
    app.add_middleware(CORSMiddleware, ...)
    app.add_middleware(SecurityHeadersMiddleware, hsts=settings.is_production)
    app.add_middleware(RequestContextMiddleware)
```

Um **middleware** é um código que roda em **todo** pedido, antes e depois da
rota. A ordem é ao contrário do que parece: **o último adicionado roda
primeiro**. Então o pedido passa assim:

```
pedido → RequestContext (dá um número ao pedido)
       → SecurityHeaders (cola avisos de segurança na resposta)
       → CORS (diz quais sites podem chamar a API)
       → rota
```

### `_lifespan`: ligar e desligar

```python
@asynccontextmanager
async def _lifespan(app: FastAPI) -> AsyncIterator[None]:
    settings: Settings = app.state.settings
    await _mark_interrupted_work(app)
    ...
    try:
        yield
    finally:
        ...
        await app.state.redis.aclose()
        await app.state.engine.dispose()
```

O `yield` é a linha mágica: **tudo antes dele roda quando o servidor liga;
tudo depois roda quando ele desliga**. No meio, o servidor fica atendendo.

Ao ligar, `_mark_interrupted_work` procura análises e datasets que estavam
rodando quando o servidor caiu e marca como "falhou". Sem isso, eles ficariam
"rodando" para sempre na tela.

### Teste você mesmo

1. Por que a conexão com o banco é criada em `_add_services` e não dentro de
   cada rota?
2. Qual middleware roda primeiro num pedido?

<details><summary>Respostas</summary>

1. Porque criar a conexão é caro. Criando uma vez, todas as rotas reaproveitam.
2. `RequestContextMiddleware`, o último a ser adicionado.

</details>

---

## Parte 3 — O coração: `backend/app/analysis/engine.py`

Quando você clica em "Rodar análise", a API responde na hora ("recebido") e
o trabalho continua em segundo plano, na função `_run`. Ela é o índice da
análise inteira:

```python
async def _run(db, storage, llm, analysis) -> None:
    version = await db.get(DatasetVersion, analysis.dataset_version_id)
    ...
    analysis.status = AnalysisStatus.PLANNING
    await emit(db, analysis.id, EventType.PLANNING)
    await db.commit()

    # 1. Planejar e validar
    planned = await _make_plan(analysis, profile, meter)

    tasks = await _save_tasks(db, analysis, planned)

    # 2. Ler os dados uma vez só (a versão gravada na análise)
    data = await _load_data(storage, version.storage_key)

    # 3. Executar em ordem
    for item, task in zip(planned, tasks, strict=True):
        if await _cancel_requested(db, analysis):
            await _cancel_remaining(db, analysis, tasks)
            return
        status = await _run_task(db, meter, analysis, item, task, data, status_by_key)
        status_by_key[task.key] = status

    if TaskStatus.COMPLETED in status_by_key.values():
        analysis.report = (await _report(meter, analysis, tasks)).model_dump(mode="json")
        await _finish(db, analysis, AnalysisStatus.COMPLETED)
    else:
        await _finish(db, analysis, AnalysisStatus.FAILED, "No task could be completed.")
```

Agora em português, como uma receita:

1. **Pega a versão da planilha** que a pessoa escolheu.
2. **Avisa a tela** que começou a planejar (`emit` manda um evento que aparece
   ao vivo no navegador).
3. **Planeja** (`_make_plan`): com IA, o orquestrador monta o plano; sem IA,
   usa um plano pronto.
4. **Grava as tarefas** no banco (`_save_tasks`), todas como "pendente".
5. **Lê a planilha uma vez só** (`_load_data`). Ler o arquivo para cada
   tarefa seria lento.
6. **Roda cada tarefa** (`_run_task`). Antes de cada uma, confere se a pessoa
   clicou em "Cancelar".
7. **Termina**: se pelo menos uma tarefa deu certo, monta o relatório. Se
   nenhuma deu, a análise falha.

### `zip(planned, tasks, strict=True)`

`zip` anda em duas listas ao mesmo tempo, de par em par:

```python
for item, task in zip(["a", "b"], [1, 2]):   # ("a", 1), depois ("b", 2)
```

`planned` tem a ferramenta a rodar; `tasks` tem a linha do banco daquela
tarefa. `strict=True` dá erro se as listas tiverem tamanhos diferentes, o que
seria um bug.

### `_run_task`: uma tarefa

```python
async def _run_task(db, llm, analysis, item, task, data, status_by_key) -> TaskStatus:
    unfinished = [key for key in task.depends_on if status_by_key.get(key) != TaskStatus.COMPLETED]
    if unfinished:
        return await _skip(db, analysis, task, unfinished)

    task.status = TaskStatus.RUNNING
    ...
    try:
        if item.spec.heavy:
            model_file = data.storage.prepare(...)
        result = await _call_tool(item, data, model_file)
    except ToolError as exc:  # erro "esperado", com mensagem para a pessoa
        task.status, task.error_message = TaskStatus.FAILED, str(exc)[:500]
    except Exception:
        ...
        task.status, task.error_message = TaskStatus.FAILED, UNEXPECTED_TASK
    else:
        task.status = TaskStatus.COMPLETED
        ...
        task.result = result.model_dump(mode="json")
        if llm is not None and not llm.exhausted:
            task.interpretation = await _interpret(llm, analysis, task, result)
    ...
    await _emit_finished(db, analysis, task, duration_ms)
```

Passo a passo:

1. **Dependências.** Se a tarefa depende de outra que não terminou bem, ela é
   pulada (`_skip`). Exemplo: "correlação" depende de "valores vazios".
2. **Roda a ferramenta** (`_call_tool`). Ferramentas pesadas (treinar modelos)
   rodam num processo separado, com limite de memória e de tempo.
3. **Dois tipos de erro:**
   - `ToolError` é um erro **esperado**, como "esta coluna não tem números".
     A mensagem aparece para a pessoa.
   - Qualquer outro erro é **inesperado** (um bug). A pessoa vê uma mensagem
     genérica, e o erro completo vai para o log, onde só quem cuida do
     servidor vê.
4. **Deu certo?** (`else` do `try`) Guarda o resultado e, se houver IA e ainda
   houver orçamento, pede a explicação.
5. **Avisa a tela** que terminou (`_emit_finished`), com quanto tempo levou.

> **`try / except / else`**: o `else` só roda se **nenhum** erro aconteceu no
> `try`. É o lugar do "deu tudo certo".

### O medidor: `backend/app/analysis/meter.py`

O motor nunca chama a IA direto. Ele chama o `LlmMeter`, que funciona como o
taxímetro de um táxi:

- repassa o pedido para a IA;
- anota quantos **tokens** (pedacinhos de texto) foram gastos, na tabela
  `llm_calls`;
- quando o total passa do limite da análise, `exhausted` vira verdadeiro e o
  motor para de chamar a IA. A análise continua, só que sem explicações.

```python
    @property
    def exhausted(self) -> bool:
        return self.used >= self.budget
```

`@property` deixa usar `meter.exhausted` como se fosse uma variável, sem `()`.

### Teste você mesmo

1. Por que a planilha é lida antes do laço, e não dentro de `_run_task`?
2. Qual a diferença entre um `ToolError` e um erro qualquer?
3. Se a IA ficar sem orçamento no meio da análise, o que acontece?

<details><summary>Respostas</summary>

1. Para ler o arquivo uma vez só. Ler de novo a cada tarefa seria lento.
2. `ToolError` é esperado e a mensagem dele aparece para a pessoa. Um erro
   qualquer é um bug: a pessoa vê uma mensagem genérica e o detalhe vai para o
   log.
3. As tarefas continuam rodando e os números continuam certos; só faltam as
   explicações escritas e o resumo.

</details>

---

## Parte 4 — A alfândega do plano: `backend/app/analysis/plan.py`

O plano da IA é só uma lista de pedidos em JSON. Antes de rodar qualquer
coisa, `validate_plan` confere **tudo**:

```python
    for task in plan.tasks:
        spec = TOOLS.get(task.tool)
        if spec is None:
            problems.append(f"Task {task.id}: tool '{task.tool}' does not exist.")
            continue
        try:
            params = spec.params(**task.params)
        except ValidationError as exc:
            problems.append(f"Task {task.id}: invalid parameters ({_first_error(exc)}).")
            continue
        if spec.check and (error := spec.check(params, profile)):
            problems.append(f"Task {task.id}: {error}")
            continue
        ...
    if problems:
        raise PlanError(problems)
```

Três perguntas para cada tarefa:

1. **A ferramenta existe?** `TOOLS` é a lista oficial. Se a IA inventar uma
   ferramenta, ela não está lá e o plano é recusado.
2. **Os parâmetros estão no formato certo?** `spec.params(**task.params)` usa
   o Pydantic para conferir: se a ferramenta pede uma coluna (texto) e veio um
   número, dá erro.
3. **As colunas existem na planilha?** `spec.check` confere, por exemplo, se a
   coluna "região" existe e é de categoria.

Repare que o código **junta todos os problemas** antes de recusar. Assim, se a
IA errar três coisas, ela recebe os três erros de uma vez e corrige tudo na
segunda tentativa.

> **`**task.params`**: abre um dicionário em argumentos com nome.
> `f(**{"column": "regiao"})` é o mesmo que `f(column="regiao")`.

### `template_plan`: o plano pronto

Sem IA, o DataMind usa um plano fixo para cada tipo de análise. A função
começa com as checagens de qualidade (comuns a todos) e depois escolhe:

```python
    if analysis_type is AnalysisType.DATA_QUALITY:
        ...
    if analysis_type is AnalysisType.STATISTICAL:
        return ExecutionPlan(tasks=tasks + _statistical_tasks(profile))
    if analysis_type is AnalysisType.ANOMALY_DETECTION:
        return ExecutionPlan(tasks=tasks + _anomaly_tasks(profile))
    if analysis_type is AnalysisType.MACHINE_LEARNING:
        return ExecutionPlan(tasks=tasks + _learning_tasks(profile, target))

    # Exploratória (o tipo padrão).
    return ExecutionPlan(tasks=(tasks + _exploratory_tasks(profile))[:MAX_TASKS])
```

Cada tipo tem seu ajudante `_..._tasks`, que olha as colunas da planilha:
se há colunas de número, entra "estatísticas"; se há duas ou mais, entra
"correlação"; se há uma coluna de data, entra "tendência no tempo".

### Teste você mesmo

1. A IA pediu a ferramenta `delete_all_data`. O que acontece?
2. Por que juntar todos os problemas em vez de parar no primeiro?

<details><summary>Respostas</summary>

1. `TOOLS.get("delete_all_data")` devolve `None`, o problema é anotado e o
   plano é recusado. Ela nunca roda.
2. Para a IA receber a lista completa e corrigir tudo de uma vez na próxima
   tentativa.

</details>

---

## Parte 5 — O detector de números inventados: `backend/app/analysis/report.py`

Esta é a proteção mais importante do projeto. Ela tem duas metades.

### Metade 1: quais números são verdadeiros?

```python
def known_numbers(results: Iterable[ToolResult]) -> list[float]:
    pieces: list[object] = []
    for result in results:
        for fact in result.facts:
            pieces += [fact.label, fact.value]
        for table in result.tables:
            pieces += table.columns
            for row in table.rows:
                pieces += row
        pieces += result.notes
    return [number for piece in pieces for number in _numbers_in(piece)]
```

Imagine que você esvazia todas as gavetas do resultado (fatos, tabelas,
notas) num balde só (`pieces`). Depois, de cada coisa do balde, você tira os
números (`_numbers_in`):

```python
def _numbers_in(piece: object) -> list[float]:
    if isinstance(piece, bool) or piece is None:  # True/False não são números aqui
        return []
    if isinstance(piece, int | float):
        return [float(piece)]
    if isinstance(piece, str):
        return [_as_float(raw) for raw in _numbers(piece)]
    return []
```

- É `True`/`False` ou vazio? Não tem número.
- É um número? Ele mesmo.
- É um texto, como `"600 linhas"`? Procura os números escritos dentro.

> **Curiosidade:** em Python, `True` também é um número (vale 1). Por isso o
> `bool` é testado **antes** do `int`; senão todo `True` viraria o número 1.

### Metade 2: o texto da IA tem número estranho?

```python
def unsupported_numbers(text: str, known: list[float], language: str = "en") -> list[str]:
    if language == "pt":
        text = english_numbers(text)
    bad = []
    for raw in _numbers(text):
        value = _as_float(raw)
        if value.is_integer() and abs(value) <= SMALL_INTEGER:
            continue
        ...
        if not any(_matches(value, decimals, number) for number in known):
            bad.append(raw)
    return bad
```

1. Em português, `0,45` vira `0.45` antes de conferir (senão seria lido como
   dois números, 0 e 45).
2. Números inteiros pequenos (até 10) passam direto: "3 grupos", "2 colunas"
   não são cálculos.
3. Para cada número do texto, procura um número verdadeiro que combine,
   aceitando arredondamento (`0.4271` escrito como `0.43`) e porcentagem
   (`0.43` escrito como `43%`).
4. Sobrou algum sem par? Ele vai para a lista `bad`, e a explicação inteira é
   jogada fora.

### Teste você mesmo

A ferramenta calculou a correlação `0.4271`. A IA escreveu: "a correlação é
de 0,43 e explica 85% das vendas". O que acontece?

<details><summary>Resposta</summary>

`0,43` vira `0.43`, que combina com `0.4271` arredondado. Mas `85%` não
combina com nenhum número calculado. Então `85` vai para a lista `bad` e a
explicação é descartada. O resultado aparece sem texto, mas sem número falso.

</details>

---

## Parte 6 — Os especialistas: `backend/app/analysis/tools/`

Cada ferramenta é uma função comum: recebe a tabela (`frame`) e os parâmetros,
e devolve um `ToolResult` com fatos, tabelas, gráficos e notas.

### 6.1 O estatístico escolhe o teste: `statistician.py`

```python
def compare_groups(frame: pd.DataFrame, params: CompareGroupsParams) -> ToolResult:
    groups, notes = _collect_groups(frame, params)
    values = list(groups.values())
    normal = {name: shapiro_p(v) for name, v in groups.items()}
    parametric = all(
        (p is not None and p > ALPHA) or len(groups[name]) >= LARGE_GROUP
        for name, p in normal.items()
    )
    levene = stats.levene(*values, center="median")
    equal_variances = bool(levene.pvalue > ALPHA)
    if len(groups) == 2:
        test = _two_groups(values[0], values[1], parametric)
    else:
        test = _many_groups(values, parametric and equal_variances)
    test_name, statistic, p_value, effect, effect_value = test
    ...
```

A pergunta é: "o preço muda de uma região para outra, ou a diferença é sorte?"

1. **`_collect_groups`** separa os valores por grupo (Norte, Sul...) e tira
   grupos com poucos valores.
2. **Os grupos parecem uma curva de sino (normais)?** O teste de Shapiro
   responde. Se todos parecem normais **ou** têm 30 valores ou mais
   (`LARGE_GROUP`), dá para comparar **médias**. Senão, compara a **ordem** dos
   valores (postos), que funciona com qualquer formato.
3. **As variâncias são parecidas?** (Levene) Isso importa para a ANOVA.
4. **Escolhe o teste:**

| Grupos | Dá para usar média? | Teste |
|---|---|---|
| 2 | sim | t de Welch |
| 2 | não | Mann-Whitney |
| 3 ou mais | sim, e variâncias parecidas | ANOVA |
| 3 ou mais | não, ou variâncias diferentes | Kruskal-Wallis |

`test_name, statistic, p_value, effect, effect_value = test` **desempacota**:
`test` é uma tupla de 5 valores, e cada um vai para uma variável.

O resultado sempre traz o **tamanho do efeito**, além do p-valor. O p-valor diz
"provavelmente não é sorte"; o tamanho do efeito diz "e a diferença é grande ou
pequena".

### 6.2 O engenheiro de ML treina modelos: `ml_engineer.py`

```python
def train_models(frame: pd.DataFrame, params: TrainParams) -> ToolResult:
    """Treina os candidatos, compara e recomenda o melhor (ou nenhum).

    Passos: (1) limpar o alvo e escolher colunas; (2) separar treino e teste;
    (3) treinar e comparar cada candidato; (4) explicar o recomendado e
    prepará-lo para ser salvo.
    """
```

A própria função diz os quatro passos. Os principais conceitos:

- **Treino e teste.** É como estudar com uma lista de exercícios e fazer a
  prova com exercícios **diferentes**. O modelo aprende com o treino (80%) e é
  avaliado no teste (20%), que ele nunca viu.
- **Validação cruzada** (`_compare`). Em vez de uma prova só, o treino é
  dividido em 5 pedaços e o modelo faz 5 "provinhas". A nota final é a média,
  mais confiável que uma prova só.
- **Baseline.** O primeiro candidato é um "chute burro": sempre prever a
  média (regressão) ou sempre a classe mais comum (classificação). Um modelo
  só serve se for **melhor que o chute**. Se nenhum
  for, nada é salvo e uma nota explica que as colunas não preveem o alvo.
- **Importância das colunas** (`_explain`). Embaralha uma coluna e vê quanto a
  nota cai. Caiu muito? A coluna era importante.

Os ajudantes:

| Ajudante | O que faz |
|---|---|
| `_compare` | Treina cada candidato e anota as notas. |
| `_explain` | Calcula as colunas mais importantes e monta os gráficos. |
| `_model_info` | Junta o que fica salvo com o modelo: algoritmo, colunas, métricas. |

### 6.3 Achando grupos sozinho: `clustering`

```python
    data, notes = _cluster_data(frame, params)
    # Mediana nos vazios e mesma escala em todas as colunas, senão a maior manda.
    prepared = make_pipeline(SimpleImputer(strategy="median"), StandardScaler()).fit_transform(data)
    tries, labels_by_k = _try_group_counts(prepared, min(params.max_clusters, len(data) - 1))
    chosen_try = max(tries, key=lambda t: t["Silhouette"])
```

1. `_cluster_data` escolhe as colunas de número que variam.
2. **Mesma escala.** Se uma coluna é "salário" (milhares) e outra é "idade"
   (dezenas), o salário dominaria tudo. O `StandardScaler` coloca todas na
   mesma régua.
3. `_try_group_counts` tenta 2 grupos, 3 grupos, 4... e dá uma nota para cada,
   a **silhueta**: perto de 1 = grupos bem separados; perto de 0 = grupos
   misturados.
4. `max(tries, key=...)` pega a tentativa de maior silhueta.

> **`lambda t: t["Silhouette"]`** é uma função de uma linha, sem nome. Aqui
> ela diz ao `max` o que comparar: a silhueta de cada tentativa.

### Teste você mesmo

1. Por que o teste não pode usar os mesmos dados do treino?
2. Um modelo teve nota pior que o baseline. Ele é salvo?

<details><summary>Respostas</summary>

1. Seria como fazer a prova com as mesmas questões da lista: a nota sairia alta
   sem provar que o modelo aprendeu.
2. Não. Só é salvo um modelo que vence o chute.

</details>

---

## Parte 7 — Limpando dados: `backend/app/services/cleaning.py`

A pessoa monta uma **receita** de limpeza (remover linhas repetidas, preencher
vazios...). Antes de rodar, cada passo é conferido:

```python
def _check_step(step: Operation, kinds: dict[str, ColumnKind]) -> str | None:
    match step:
        case RemoveDuplicateRows():
            return None  # vale para qualquer tabela
        case RemoveRowsWithEmpty():
            return _missing(step.columns, kinds)
        case FillEmpty():
            return _missing([step.column], kinds) or _check_fill(step, kinds[step.column])
        case RemoveColumns():
            return _check_remove_columns(step, kinds)
        case ConvertType():
            return _check_convert(step, kinds)
        case TrimText():
            return _check_trim(step, kinds)
```

- Devolver `None` = "este passo está certo".
- Devolver um texto = "este é o problema".
- `kinds` é um dicionário `{"nome da coluna": tipo}`.

O detalhe esperto: **o dicionário `kinds` muda enquanto a receita é
conferida.** Veja:

```python
def _check_remove_columns(step: RemoveColumns, kinds: dict[str, ColumnKind]) -> str | None:
    ...
    for name in step.columns:  # os próximos passos não enxergam mais essas colunas
        del kinds[name]
    return None
```

Se o passo 1 remove a coluna "cidade" e o passo 2 tenta preencher "cidade", o
passo 2 recebe o erro "a coluna não existe nesta etapa". A conferência
**simula** a receita antes de rodar de verdade, sem tocar nos dados.

> **`A or B`** com funções: se `A` devolver algo (um problema), esse é o
> resultado e `B` nem roda. Se `A` devolver `None`, roda `B`. Em
> `_missing(...) or _check_fill(...)`, primeiro confere se a coluna existe;
> só se existir, confere o preenchimento.

### Teste você mesmo

Receita: (1) converter "preço" para texto; (2) preencher vazios de "preço"
com a média. O passo 2 passa?

<details><summary>Resposta</summary>

Não. O passo 1 muda o tipo de "preço" para texto em `kinds`. No passo 2, a
média precisa de uma coluna de número, então `_check_fill` devolve o erro.

</details>

---

## Parte 8 — Prevendo com um modelo salvo: `backend/app/ml/predict.py`

Quando você digita uma linha no formulário de previsão, os valores chegam
como texto e precisam virar o tipo certo:

```python
def _prepare(schema, rows, names, *, file: bool) -> Prepared:
    expected = [c.name for c in schema]
    missing = [name for name in expected if name not in names]
    if missing:
        raise InvalidInputError([f"Missing column: {name}." for name in missing])
    converted = _convert_rows(schema, rows, file=file)
    warnings = _warnings(schema, converted, extra=[n for n in names if n not in expected])
    return Prepared(frame=_to_frame(schema, converted), warnings=warnings)
```

Três passos:

1. **Faltou coluna?** Se o modelo precisa de "quantidade" e ela não veio,
   recusa.
2. **Converte cada valor** (`_convert_rows`): o texto `"12.5"` vira o
   número 12.5, e `"yes"`, `"true"` ou `"1"` viram verdadeiro. O que não dá
   para converter é recusado: `"12,5"` (com vírgula) e `"sim"` dão erro, porque
   aqui o formato é o do inglês. Os erros são **juntados**, para a pessoa ver todos
   de uma vez ("linha 3, preço: não é um número").
3. **Avisos** (`_warnings`): colunas a mais são ignoradas, e categorias que o
   modelo nunca viu são avisadas. Avisos não impedem a previsão.

Um detalhe que pega muita gente:

```python
def _to_number(value: Any) -> float:
    if isinstance(value, bool):  # em Python, True também é um int
        raise ValueError("is not a number")
```

O mesmo truque da Parte 5: `True` passaria como 1 se não fosse barrado.

---

## Parte 9 — Os agentes de IA: `backend/app/analysis/agents.py`

São sete agentes do Google ADK, todos com o mesmo modelo e cada um com sua
instrução:

| Agente | Trabalho |
|---|---|
| `orchestrator` | Transforma a pergunta num plano em JSON. |
| 5 especialistas | Explicam o resultado da ferramenta que é deles. |
| `report_writer` | Escreve o resumo final. |

Cada agente é criado assim:

```python
        agent = LlmAgent(
            name="orchestrator",
            model=self._llm,
            instruction=in_language(ORCHESTRATOR_INSTRUCTION, language),
            output_schema=LlmPlan,
        )
```

`output_schema=LlmPlan` obriga a resposta a ter o formato do plano. Depois,
o plano ainda passa pela alfândega da Parte 4.

**Os agentes não fazem contas nem rodam ferramentas.** Eles só planejam e
escrevem. Quem roda as ferramentas é o motor da Parte 3.

O motor nem sabe que o ADK existe: ele conversa com um **contrato**
(`analysis/llm.py`) que diz "preciso de algo com `plan`, `interpret` e
`summarize`". É como uma tomada: o ADK encaixa nela, e nos testes encaixamos
um LLM falso que responde sempre a mesma coisa. Assim os testes não gastam
dinheiro nem dependem da internet.

---

## Parte 10 — O React que você vai encontrar

### 10.1 Componente = função que devolve tela

```tsx
function RejectedProblems({ problems }: { problems: string[] }) {
  const { t } = useI18n();
  return (
    <div role="alert" className="...">
      <p className="font-medium text-fg">{t("The cleaning was not saved")}</p>
      <ul className="list-disc pl-5 text-fg-muted">
        {problems.map((problem) => (
          <li key={problem}>{problem}</li>
        ))}
      </ul>
    </div>
  );
}
```

- O nome começa com letra maiúscula: `RejectedProblems`.
- Recebe **props**, os "parâmetros" do componente: aqui, `problems`.
- Devolve algo parecido com HTML (é o **JSX**).
- `{...}` dentro do JSX = "aqui entra código JavaScript".
- `problems.map(...)` transforma cada problema num `<li>`. O `key` ajuda o
  React a saber qual item é qual.
- `t("...")` traduz o texto para o idioma escolhido.

Usar o componente é como usar uma tag HTML:

```tsx
{problems.length > 0 ? <RejectedProblems problems={problems} /> : null}
```

Leia: "se há problemas, mostre a caixa de problemas; senão, nada".

### 10.2 Estado: a memória da tela

```tsx
const [steps, setSteps] = useState<CleaningOperation[]>([]);
```

- `steps` é o valor atual (começa como lista vazia `[]`).
- `setSteps` troca o valor. Quando ele muda, o React **redesenha** a tela
  sozinho.

**Nunca** altere o estado direto (`steps.push(...)`). Crie uma lista nova:

```tsx
  function remove(index: number) {
    setSteps((current) => current.filter((_, i) => i !== index));
    setProblems([]);
  }
```

`filter` cria uma lista nova sem o item da posição `index`.

### 10.3 Hooks de dados: `useAlgo`

```tsx
const conversation = useConversation(conversationId);
if (conversation.isPending) return <LoadingState ... />;
if (conversation.isError) return <ErrorState ... />;
return <Thread conversation={conversation.data} ... />;
```

Toda busca de dados tem três estados: **carregando**, **erro** e **pronto**.
O padrão é sempre o mesmo: trata carregando, trata erro, e só então usa
`.data`. Você vai ver isso em quase toda tela.

### Teste você mesmo

1. Por que `setSteps(current.filter(...))` e não `steps.splice(index, 1)`?
2. O que aparece enquanto `conversation.isPending` é verdadeiro?

<details><summary>Respostas</summary>

1. O React só percebe a mudança quando recebe uma lista **nova**. Mexer na
   lista antiga não redesenha a tela.
2. O `LoadingState`, os blocos cinza de "carregando".

</details>

---

## Parte 11 — As peças que se repetem no frontend

Na simplificação, código que estava copiado em várias telas virou **um
componente só**. A regra é: **escreveu duas vezes igual? Vira componente.**

| Componente | Arquivo | Onde aparece |
|---|---|---|
| `VersionSelect` | `features/datasets/version-select.tsx` | Iniciar análise e limpeza de dados |
| `TargetSelect` | `features/analyses/target-select.tsx` | Iniciar análise e espaço de trabalho |
| `ProjectFilter` | `features/projects/project-filter.tsx` | Listas de modelos e relatórios |
| `ShowMore` | `components/ui/show-more.tsx` | Listas de modelos e relatórios |

### Exemplo: `ShowMore`

```tsx
export function ShowMore({ shown, limit, max, fetching, onMore, maxNote }) {
  const { t } = useI18n();
  if (shown >= max) return <p className="text-sm text-fg-muted">{maxNote}</p>;
  if (shown < limit) return null;
  return (
    <Button variant="secondary" ... onClick={onMore} disabled={fetching}>
      {fetching ? <Spinner /> : null}
      {t("Show more")}
    </Button>
  );
}
```

Três situações, de cima para baixo:

1. Já mostrou o máximo que o servidor envia (200)? Mostra um aviso.
2. Veio **menos** do que foi pedido? Então acabou, não há mais nada: não
   mostra o botão.
3. Senão, mostra o botão "Mostrar mais".

Esse estilo, com vários `return` cedo, se chama **guard clause** (cláusula de
guarda): trata os casos especiais primeiro e deixa o caso normal no fim. É mais
fácil de ler que vários `if/else` aninhados.

### Exemplo: escolher o dataset certo (`workspace-view.tsx`)

```tsx
function pickDataset(
  datasets: Dataset[],
  chosen: string | null,
  lastMessageDataset: string | null | undefined,
): string {
  const ready = new Set(datasets.map((item) => item.id));
  if (chosen && ready.has(chosen)) return chosen;
  if (lastMessageDataset && ready.has(lastMessageDataset)) return lastMessageDataset;
  return datasets[0]?.id ?? "";
}
```

Ordem de preferência: o que a pessoa escolheu → o da última mensagem → o
primeiro da lista. Só valem datasets prontos (`ready`).

- `Set` é um conjunto: `ready.has(id)` responde "está lá?" muito rápido.
- `datasets[0]?.id` = "o id do primeiro, se existir". O `?.` evita erro quando
  a lista está vazia.
- `?? ""` = "se não deu nada, use texto vazio".

Essa é uma **função pura**: só olha o que recebe e devolve um resultado, sem
mexer em nada. Funções puras são as mais fáceis de entender e de testar.

---

## Parte 12 — Uma lição de bug: o Ctrl+Enter

No espaço de trabalho, Ctrl+Enter envia a mensagem. O código antigo era:

```tsx
if (event.key === t("Enter") && (event.ctrlKey || event.metaKey)) {
```

`t("Enter")` é a **tradução** da palavra "Enter". Funcionava só porque a
tradução em português também era "Enter". Se alguém traduzisse para
"Entrar", o atalho pararia de funcionar em português, sem nenhum erro na tela.

A correção:

```tsx
if (event.key === "Enter" && (event.ctrlKey || event.metaKey)) {
```

O navegador sempre chama a tecla de `"Enter"`, em qualquer idioma. **Traduza
o que a pessoa lê, nunca nomes que o computador usa** (teclas, nomes de
campos, códigos de erro).

Junto veio um teste que abre a tela em português, digita e aperta Ctrl+Enter
(`features/conversations/workspace.test.tsx`). Esse é o hábito certo:
**achou um bug, escreva um teste que o pegaria.**

---

## Parte 13 — Como ter certeza de que a simplificação não quebrou nada

Mudar código sem mudar o que ele faz tem nome: **refatoração**. A pergunta é:
como saber que nada mudou?

1. **Os testes que já existiam.** 412 no backend, 240 no frontend e 21 de
   ponta a ponta (um robô usando o site num navegador). A cada
   mudança rodaram os testes ligados a ela, e no final rodou tudo.
2. **Comparar antes e depois.** Para o treino de modelos, os testes
   estatísticos e o agrupamento, a versão antiga e a nova rodaram com os
   **mesmos dados**, e as saídas foram comparadas. Deram iguais
   (com uma ressalva, logo abaixo).
3. **Um commit por mudança.** Se algo quebrasse, dava para achar exatamente
   qual mudança causou e desfazer só ela.

Uma surpresa no caminho: no agrupamento, as duas versões diferiam no 16º
dígito de um número (`...794` contra `...795`). Rodando a **mesma** versão
duas vezes, isso também acontecia. A causa é o K-Means usar vários núcleos do
processador, que somam os números em ordens diferentes. Arredondando para 8
casas, as versões eram iguais. **Antes de culpar a sua mudança, confira se o
resultado já variava sozinho.**

---

## Parte 14 — Roteiro de estudo em 7 dias

| Dia | Leia | Faça |
|---|---|---|
| 1 | Partes 0 e 1 | Abra `backend/app/main.py` e ache cada linha da Parte 2. |
| 2 | Parte 2 | Rode o backend e abra `http://localhost:8000/api/v1/docs`. |
| 3 | Parte 3 | Em `engine.py`, escreva num papel os 7 passos de `_run` sem olhar o guia. |
| 4 | Partes 4 e 5 | Rode `uv run pytest tests/unit -k numbers` e leia um dos testes. |
| 5 | Partes 6, 7 e 8 | Escolha uma ferramenta e explique em voz alta o que ela calcula. |
| 6 | Partes 10 e 11 | Abra `show-more.tsx` e mude o texto do botão; veja a tela mudar. Depois desfaça. |
| 7 | Parte 12 do [guia completo](guia-completo.md) | Responda as 10 perguntas de entrevista em voz alta, abrindo o arquivo de cada uma. |

Dica final: numa entrevista, ninguém espera que você saiba cada linha. Espera
que você saiba **explicar as decisões**: por que a IA não calcula, por que os
números são conferidos, por que cada um só vê os próprios dados, e por que
existem testes. Este guia e o guia completo têm essas respostas.
