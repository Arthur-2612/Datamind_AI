# Limpeza de dados e versões do dataset

Este capítulo explica como a limpeza funciona (ADR-0020). Abra os arquivos
citados enquanto lê.

## O problema

Uma planilha real vem suja: linhas repetidas, células vazias, números
guardados como texto, espaços sobrando. Antes, o DataMind só **apontava**
esses problemas (aba Quality). Agora a pessoa pode **corrigir**, mas com uma
regra importante: **o arquivo original nunca muda.**

## A ideia: versões

Pense num documento com "histórico de versões":

```
Versão 1  ← o arquivo enviado (upload)
   │  remover linhas repetidas, preencher vazios com a média
   ▼
Versão 2  ← uma cópia limpa
   │  remover a coluna "data"
   ▼
Versão 3
```

Cada limpeza cria a versão **N+1** a partir de uma versão base (por padrão, a
atual). A base continua lá, intacta. A **versão atual** é a de maior número
que está pronta (`status = "ready"`). Uma análise sempre guarda qual versão
leu (`analyses.dataset_version_id`), então resultados antigos continuam
explicáveis mesmo depois de novas limpezas.

No banco (`backend/app/models/dataset.py`), cada linha de `dataset_versions`
tem o próprio status, perfil e o campo `transformation_metadata`, com a
receita e o que cada passo mudou. A migration
`backend/migrations/versions/20261222_0013_add_dataset_version_lineage.py`
acrescentou essas colunas e preencheu as versões que já existiam.

### Por que o dataset guarda uma "cópia" da versão atual?

As telas e listas mostram `row_count`, `column_count` e `profile` do dataset.
Em vez de procurar a versão atual em toda consulta, esses campos são uma
**cópia** da versão atual, atualizada na mesma transação em que a versão
nova fica pronta. É uma desnormalização: duplicamos um dado para ler mais
fácil, e cuidamos para que as duas cópias mudem juntas.

## A receita: um catálogo fechado

Arquivo: `backend/app/services/cleaning.py`.

A pessoa não escreve código nem fórmulas. Ela escolhe operações de uma lista
fechada, cada uma com parâmetros conferidos pelo Pydantic:

| Operação | Exemplo |
|---|---|
| `remove_duplicate_rows` | tirar linhas idênticas |
| `remove_rows_with_empty` | tirar linhas com `preco` vazio |
| `fill_empty` | preencher `preco` vazio com a média |
| `remove_columns` | remover a coluna `data` |
| `convert_type` | transformar `quantidade` em número |
| `trim_text` | tirar espaços de `" Pao "` |

### União discriminada

Como o Pydantic sabe qual modelo usar para cada passo? Pelo campo
`operation`:

```python
Operation = Annotated[
    RemoveDuplicateRows | RemoveRowsWithEmpty | FillEmpty | ...,
    Field(discriminator="operation"),
]
```

Se chega `{"operation": "fill_empty", ...}`, ele valida com `FillEmpty`. Um
nome desconhecido, como `"run_python"`, é recusado. E `extra="forbid"` recusa
campos a mais: um `"where": "preco > 10"` não vira filtro escondido.

**Por que fechado?** Conteúdo de dataset e de usuário é dado não confiável.
Sem `eval`, sem `DataFrame.query`, sem expressões livres, nenhum texto vira
código.

## Conferir antes, aplicar depois

`check_recipe` confere a receita **passo a passo**, simulando as colunas:

```
colunas: produto, preco, data
passo 1: remove_columns ["preco"]   → colunas: produto, data
passo 2: fill_empty "preco"         → erro: 'preco' does not exist at this step
```

Se houver qualquer problema, a API responde `422` com a lista
(`details.problems`) e **nada é gravado**. Só uma receita sem problemas vira
uma versão `processing`.

`apply_recipe` roda as operações com pandas e **conta** o que cada uma mudou
de fato: "1 row removed", "1 cell filled with 27.5". Esses números aparecem na
tela; o navegador nunca estima nada.

Um detalhe do pandas 3: com _copy-on-write_, `frame.copy(deep=False)` cria um
novo DataFrame sem copiar a memória, e mudar uma coluna dele não altera o
original. Um teste (`test_the_base_frame_is_never_changed`) garante que a
versão base não muda; ao trocar o código para escrever no DataFrame de
entrada, o teste falhou, como devia.

## Em segundo plano, como o upload

Arquivo: `backend/app/services/dataset_versions.py`.

1. `create_version` (durante o pedido): confere tudo, grava a versão
   `processing`, registra `dataset.version_created` na auditoria e responde
   `202`.
2. `process_version` (depois da resposta): lê o Parquet da base, aplica a
   receita, grava o Parquet novo e calcula o perfil.

Se der errado, **só a versão nova falha**: o dataset continua `ready` com a
versão anterior. Se a API desligar no meio, ao ligar ela marca as versões
`processing` como `failed` (`fail_interrupted`).

Regras extras: uma limpeza por vez em cada dataset (`409
version_in_progress`), no máximo `DATASET_MAX_VERSIONS` versões e
`CLEANING_MAX_OPERATIONS` passos.

### E se dois pedidos chegarem juntos?

Os dois poderiam passar pela conferência "não há limpeza rodando" e tentar
criar a versão 2. A restrição única `(dataset_id, version_number)` no banco
impede: o segundo `commit` falha com `IntegrityError`, e a API responde `409`.
O banco é a última linha de defesa.

## Na tela

Arquivos: `frontend/src/features/datasets/`.

- **Aba Versions** (`versions-panel.tsx`): cada versão com status, linhas,
  colunas, a receita em frases e o que cada passo mudou.
- **Editor** (`cleaning-editor.tsx`): cada passo só oferece as colunas que
  existem naquele ponto (`columnsAt` em `cleaning.ts`, a mesma simulação do
  servidor). Antes de criar, um diálogo lista os passos e avisa que a base
  não muda.
- **Seletores de versão**: na aba Rows ("Show version") e em "Run analysis"
  ("Dataset version"). Uma versão antiga pode ter outras colunas, então a
  lista de colunas-alvo vem do perfil daquela versão.

### Um bug que só aparecia às vezes

A tela recarregava o dataset quando via uma versão deixar de estar
`processing`. Mas uma limpeza pequena termina em milissegundos, às vezes
**antes** da primeira consulta da tela, que nunca via `processing` e não
recarregava: o resumo mostrava "Version 2" com as linhas da versão 1. O teste
E2E pegou isso em uma de três execuções. A correção compara **qual é a versão
atual** antes e depois, o que funciona nas duas ordens; um teste de unidade
(`versions-api.test.tsx`) prova o caso rápido.

Lição: quando algo depende de "ver um estado intermediário", pergunte o que
acontece se esse estado passar rápido demais para ser visto.

## Para testar você mesmo

```
cd backend && uv run pytest tests/unit/test_cleaning.py tests/integration/test_cleaning_api.py
cd frontend && pnpm exec playwright test e2e/cleaning.spec.ts
```
