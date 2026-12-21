# Fase 2 — Projetos e envio de planilhas

Nesta fase o sistema começou a trabalhar com dados de verdade. Agora a pessoa
consegue:

1. criar um **projeto** (uma pasta para um trabalho, ex.: "Vendas 2026");
2. **enviar um arquivo** (CSV, Excel, Parquet ou JSON) para dentro dele;
3. ver o arquivo ser **processado** e, em seguida, **explorar** cada coluna:
   média, mínimo, máximo, valores mais comuns, vazios e problemas de qualidade.

Leia junto com o código. Os arquivos citados têm comentários em português
explicando o *porquê* de cada decisão.

---

## 1. Projetos: o CRUD mais simples do sistema

**CRUD** é a sigla para as quatro operações básicas: **C**riar, **R**ead (ler),
**U**pdate (alterar) e **D**elete (apagar). Os projetos são exatamente isso.

| Pedido | Rota | O que faz |
|---|---|---|
| `GET /api/v1/projects` | listar | devolve os projetos **do usuário logado** |
| `POST /api/v1/projects` | criar | recebe nome e descrição |
| `GET /api/v1/projects/{id}` | ler um | 404 se não existir **ou for de outra pessoa** |
| `PATCH /api/v1/projects/{id}` | alterar | muda só o que foi enviado |
| `DELETE /api/v1/projects/{id}` | apagar | "apagamento lógico" (veja abaixo) |

Siga o caminho de um pedido nestes três arquivos, nesta ordem:

```
api/v1/projects.py      → recebe o pedido HTTP e chama o serviço
services/projects.py    → a regra de negócio, consultando o banco
models/project.py       → como a tabela "projects" é no banco
```

> Simplificação desta fase: os serviços consultam o banco diretamente, sem
> uma camada extra de "repositório". Para o tamanho atual do projeto, isso
> deixa o código mais curto e fácil de seguir.

### Isolamento: ninguém vê o projeto do outro

Toda consulta tem o filtro `Project.user_id == user.id`. Se a Ana tentar abrir
o projeto do Bruno, a busca não encontra nada e a resposta é **404 (não
encontrado)**, e não 403 (proibido). Assim a API nem confirma que aquele id
existe. Há um teste só para isso: `test_projects_api.py`.

### Apagamento lógico (soft delete)

Apagar um projeto não remove a linha do banco: preenchemos a coluna
`deleted_at` com a data. Todas as consultas ignoram linhas com `deleted_at`
preenchido. Vantagens: dá para auditar e, no futuro, recuperar.

E se a pessoa apagar "Vendas" e criar outro "Vendas"? O banco tem um **índice
único parcial**: o nome só precisa ser único **entre os projetos não
apagados** (`WHERE deleted_at IS NULL`). Veja a migration
`migrations/versions/20261219_0002_create_projects_table.py`.

---

## 2. O caminho de um arquivo enviado

Este é o fluxo mais importante da fase. Acompanhe com o desenho:

```
 Navegador                    API (FastAPI)                         Disco / Banco
 ─────────                    ─────────────                         ─────────────
 escolhe vendas.csv
   │ XHR com barra de progresso
   ▼
 POST /projects/{id}/datasets ─► 1. o projeto é seu? (senão 404)
                                 2. extensão aceita? (senão 415)
                                 3. copia em pedaços de 1 MB,
                                    somando o tamanho (passou? 413)
                                    e calculando o "checksum"        ─► datasets/<id>/original.csv
                                 4. o conteúdo bate com o tipo?
                                    (senão 422)
                                 5. grava o dataset com
                                    status "uploaded"               ─► tabela datasets
   ◄── 202 Accepted ─────────── responde na hora
                                 6. EM SEGUNDO PLANO:
                                    status "processing"
                                    pandas lê o arquivo
                                    limpa nomes de colunas
                                    salva em Parquet                 ─► datasets/<id>/v1.parquet
                                    calcula o perfil                 ─► coluna "profile" (JSON)
                                    status "ready" (ou "failed")
 a tela pergunta a cada 2 s ──► GET /datasets/{id}
 até ver "ready" ou "failed"
```

### Por que responder 202 e processar "em segundo plano"?

Ler um arquivo grande e calcular estatísticas pode levar vários segundos. Se a
API só respondesse no final, a tela ficaria travada e a conexão poderia cair.
Então a API **guarda o arquivo, responde logo** com o código **202 Accepted**
("recebi, vou processar") e faz o trabalho pesado depois.

Usamos o recurso mais simples do FastAPI para isso: `BackgroundTasks`
(`api/v1/datasets.py`). A função `process_dataset` roda logo depois que a
resposta é enviada. Como o pandas é lento e "síncrono", ele roda numa thread
separada com `asyncio.to_thread`, para não travar os outros pedidos.

Essa escolha está registrada na decisão de arquitetura
[ADR-0014](../decisions/0014-simple-background-ingest.md). O preço dela: se o
servidor desligar no meio de um processamento, o trabalho se perde. Por isso,
ao ligar, a API chama `fail_interrupted` e marca esses datasets como
"failed", com uma mensagem pedindo para enviar de novo. Nada fica "carregando
para sempre".

### Os quatro status

| Status | Significa | A tela mostra |
|---|---|---|
| `uploaded` | arquivo guardado, esperando | "Waiting" com indicador girando |
| `processing` | lendo e calculando | "Processing" |
| `ready` | pronto para explorar | o perfil completo |
| `failed` | não deu para ler | o motivo (ex.: "The file has no data rows.") |

### Um bug real que encontramos (e a lição)

Nos testes, o dataset ficava "uploaded" para sempre, mesmo com o
processamento terminando. A causa: a sessão do banco usada no pedido de upload
continuava **aberta** enquanto a tarefa em segundo plano rodava, e ao fechar
ela desfazia o que a tarefa tinha gravado.

A correção foi uma linha em `api/deps.py`: `Depends(get_session,
scope="function")`. Agora a sessão fecha assim que a função da rota termina,
**antes** da resposta e da tarefa. Bônus: em produção, a conexão com o banco
volta para o "pool" em vez de ficar presa durante o processamento.

Lição: tarefas em segundo plano devem abrir **a própria** sessão do banco
(é o que `process_dataset` faz com `session_factory()`).

---

## 3. Arquivo enviado é dado não confiável

Qualquer pessoa pode enviar qualquer coisa, inclusive um arquivo malicioso.
Por isso (`services/datasets.py` e `services/ingest.py`):

- **O nome do arquivo nunca vira caminho no disco.** Guardamos em
  `datasets/<id-gerado-por-nós>/original.csv`. Um nome como
  `../../etc/passwd` não consegue escapar da pasta (ataque chamado *path
  traversal*). `infrastructure/storage.py` ainda confere isso de novo.
- **Conferimos a "assinatura"** (os primeiros bytes): um `.xlsx` de verdade é
  um arquivo ZIP; um Parquet começa com `PAR1`. Renomear `foto.exe` para
  `dados.xlsx` não engana.
- **Planilhas com macros são recusadas.** Macros são programas escondidos na
  planilha.
- **Limites de tamanho, linhas e colunas**, para um arquivo enorme não
  derrubar o servidor.
- **O conteúdo nunca é executado.** O pandas só lê os valores. Nenhum texto
  da planilha vira comando, nem para o código nem (nas próximas fases) para
  a IA.

---

## 4. Por que salvar em Parquet?

CSV é texto: para achar a linha 10.000, é preciso ler as 9.999 anteriores.
**Parquet** é um formato binário e **colunar** (guarda coluna por coluna),
compactado, que já sabe o tipo de cada coluna (número, data...).

Além disso, gravamos o Parquet em **blocos de 10.000 linhas** (*row groups*).
Quando a tela pede as linhas 20.000 a 20.050, `_read_rows` olha o índice do
arquivo e lê **só o bloco** que contém essas linhas. É assim que a aba "Rows"
pagina um arquivo de milhões de linhas sem carregar tudo na memória.

---

## 5. O perfil das colunas (estatística básica)

`services/profiling.py` calcula tudo com o pandas. A tela **só desenha**: não
faz conta nem inventa número (um dos princípios do projeto).

Primeiro, cada coluna recebe um tipo:

| Tipo | Regra | Exemplo |
|---|---|---|
| Number | valores numéricos | preço, quantidade |
| Date | datas | data da venda |
| Yes/No | verdadeiro/falso | ativo |
| Category | poucos valores diferentes (até 50, ou até metade das linhas) | região, categoria |
| Text | muitos valores diferentes | nome, comentário |

Para **números**:

- **Média**: soma dividida pela quantidade. Ex.: 10, 20, 30, 40 → 25.
- **Mediana**: o valor do meio quando ordenamos. Menos sensível a valores
  extremos que a média.
- **Quartis (25º e 75º percentil)**: 25% dos valores estão abaixo do
  primeiro; 75% abaixo do terceiro.
- **Desvio padrão**: o quanto os valores se espalham em volta da média. Para
  10, 20, 30, 40 é 12,91 (usamos o desvio *amostral*, que divide por n − 1).
- **Histograma**: dividimos do mínimo ao máximo em 10 faixas e contamos
  quantos valores caem em cada uma. As barrinhas na tela são isso.

Para **categorias e textos**: os 5 valores mais frequentes e quantas vezes
aparecem. Para **datas**: a mais antiga e a mais recente.

### Alertas de qualidade

| Alerta | Quando aparece |
|---|---|
| Valores vazios | mais de 20% da coluna está vazia |
| Coluna constante | todos os valores preenchidos são iguais |
| Linhas repetidas | linhas idênticas por completo |
| Parece um identificador | cada linha tem um valor diferente, em texto ou número inteiro (ex.: `cliente_id`) |

Os testes em `tests/unit/test_profiling.py` conferem esses números com contas
feitas à mão e com o `describe()` do próprio pandas.

---

## 6. O que mudou no frontend

### Hooks de dados com TanStack Query

Em `features/projects/api.ts` e `features/datasets/api.ts`, cada chamada da
API vira um *hook* (`useProjects`, `useDataset`...). O TanStack Query guarda a
resposta em **cache**, identificada por uma **chave** (`["projects"]`). Depois
de criar um projeto, chamamos `invalidateQueries({ queryKey: ["projects"] })`:
o cache daquela chave é marcado como velho e a lista é buscada de novo.

### Polling: perguntar de tempos em tempos

Enquanto algum dataset está "uploaded" ou "processing", os hooks usam
`refetchInterval` para consultar a API a cada 2 segundos. Quando todos estão
"ready" ou "failed", param sozinhos.

### Upload com barra de progresso

O `fetch` do navegador não informa quantos bytes já subiram; o
`XMLHttpRequest` (XHR), sim (`xhr.upload.onprogress`). Por isso o upload usa
XHR (`uploadDataset`), enviando o mesmo cabeçalho CSRF das outras chamadas e
renovando a sessão uma vez se o token tiver expirado.

O navegador também confere extensão e tamanho **antes** de enviar
(`checkFile`), só para responder rápido. O servidor confere tudo de novo:
validação no navegador é conforto, nunca segurança.

### Rotas dinâmicas

Pastas com colchetes viram partes variáveis da URL:
`app/(app)/datasets/[datasetId]/page.tsx` atende `/datasets/qualquer-id`, e o
id chega em `params`. Para essas páginas, o Next 16 exige que componentes que
leem a URL fiquem dentro de um `<Suspense>`; por isso o `layout.tsx` da área
logada envolve o `SessionGate` com ele.

### Todos os estados de cada tela

Cada tela trata: **carregando** (esqueleto), **vazio** (com o próximo passo,
ex.: "Create a project"), **erro** (com "Try again"), **sucesso** e
**desabilitado** (ex.: botão de enviar durante um upload).

---

## 7. Testes desta fase

| Onde | O que garante |
|---|---|
| `backend/tests/unit/test_ingest.py` | leitura de cada formato, separador `;` e vírgula decimal, limites, assinaturas |
| `backend/tests/unit/test_profiling.py` | estatísticas e alertas com valores conhecidos |
| `backend/tests/unit/test_preview.py` | paginação que atravessa blocos do Parquet |
| `backend/tests/integration/test_datasets_api.py` | upload → processamento → perfil, erros 413/415/422, isolamento entre usuários, apagar |
| `frontend/src/features/datasets/datasets.test.tsx` | checagem de arquivo, status, perfil na tela |
| `frontend/e2e/datasets.spec.ts` | navegador de verdade: criar projeto, enviar CSV, conferir média 25 e desvio 12,91, paginação, acessibilidade, apagar |

---

## 8. Exercícios para fixar

1. Envie um CSV com uma coluna totalmente igual e encontre o alerta na aba
   "Quality". Depois ache, em `profiling.py`, a linha que cria esse alerta.
2. Em `test_profiling.py`, crie um teste para uma coluna com 30% de vazios e
   confira o alerta "missing_values".
3. Siga o pedido `DELETE /api/v1/datasets/{id}` da tela (`dataset-view.tsx`)
   até o banco (`services/datasets.py`). Por que a resposta é 204?
4. Mude `POLL_INTERVAL_MS` para 5000 e observe, na aba "Network" do
   navegador, a frequência dos pedidos.

## Glossário da fase

| Termo | Em uma linha |
|---|---|
| CRUD | Criar, ler, alterar e apagar |
| Soft delete | "Apagar" marcando uma data, sem remover a linha |
| Índice único parcial | Regra de "sem repetição" que vale só para parte das linhas |
| 202 Accepted | "Recebi; o resultado fica pronto depois" |
| Tarefa em segundo plano | Código que roda depois que a resposta foi enviada |
| Thread | Uma "linha de execução" paralela, usada aqui para o pandas não travar a API |
| Parquet | Formato de arquivo colunar, compacto e rápido para dados |
| Row group | Bloco de linhas dentro do Parquet que pode ser lido sozinho |
| Checksum (SHA-256) | "Impressão digital" do arquivo; muda se um byte mudar |
| Path traversal | Ataque que usa `../` no nome para escapar de uma pasta |
| Polling | Perguntar ao servidor de tempos em tempos se algo mudou |
| XHR | Jeito antigo de fazer pedidos HTTP que informa o progresso do envio |
| Cache (TanStack Query) | Cópia em memória das respostas, identificada por uma chave |
| Mediana / quartil | Valores que dividem os dados ordenados ao meio / em quatro partes |
| Desvio padrão | Medida de quanto os valores se afastam da média |
| Histograma | Contagem de valores por faixa |
