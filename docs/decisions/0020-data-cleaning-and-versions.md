# ADR-0020 — Limpeza de dados com novas versões do dataset

- **Status:** Aceita (aprovada pelo dono do projeto em 2026-12-22)
- **Data:** 2026-12-22

## Contexto

A limpeza de dados estava prevista desde o começo, mas nunca foi feita:

- o backlog, item 3.5, lista para o Data Engineer "clean, transform (com novas
  versões)";
- a ADR-0007 diz que "transformações do Data Engineer criam a versão N+1 com
  `parent_version_id` e `transformation_metadata`";
- a ADR-0019 promete o fluxo de ponta a ponta "aplicar limpeza e ver a nova
  versão sem perder a anterior";
- o critério de aceitação 5 diz que a limpeza "cria versão N+1 com metadados
  e não altera a anterior".

A Fase 3 entregou só as ferramentas que **olham** os dados (valores
vazios, linhas repetidas, tipos misturados). As que **alteram** ficaram de
fora sem registro. Hoje:

- `dataset_versions` tem só `dataset_id`, `version_number`, `storage_key` e
  `row_count`; não existem `parent_version_id` nem `transformation_metadata`;
- todo dataset tem apenas a versão 1, e o perfil (`profile`), as linhas e as
  colunas ficam na tabela `datasets`;
- análises e modelos já guardam a versão usada (`dataset_version_id`) e
  sempre pegam a mais recente; a pré-visualização também;
- o upload processa em segundo plano (`BackgroundTasks`, ADR-0014) e, ao
  ligar a API, marca como `failed` todo dataset que ficou `processing`;
- a ADR-0017 adiou a "aprovação humana" até existir uma ação que a
  justifique, e citou como exemplo justamente gravar uma nova versão do
  dataset.

A limpeza é a primeira ação da plataforma que **produz dados novos** a partir
dos dados da pessoa. Por isso ela mexe em segurança (o que pode ser
executado), em dados (versões e retenção) e em escopo.

## Decisão

### 1. Quem decide e quem executa

A limpeza é uma **ação da pessoa**, feita num formulário, e não um passo que o
LLM coloca num plano de análise. O LLM não escolhe, não executa e não descreve
operações de limpeza nesta entrega.

Por quê: alterar dados precisa de consentimento explícito. Deixar o
planejador incluir uma limpeza exigiria pausar a análise até alguém aprovar,
e o motor simples não retoma análises pausadas (ADR-0017). Com o formulário,
a confirmação é o próprio clique, e não há nada para retomar.

### 2. Um catálogo fechado de operações

Só existem estas operações, cada uma com parâmetros validados por um modelo
Pydantic (`extra="forbid"`, união discriminada pelo campo `operation`). Nomes
de colunas são dados: nada é interpretado como código, e não existe
`eval`/`exec` nem expressão livre.

| Operação | Parâmetros | O que faz |
|---|---|---|
| `remove_duplicate_rows` | nenhum | Remove linhas idênticas, mantendo a primeira. |
| `remove_rows_with_empty` | `columns` (lista ou vazio = todas) | Remove linhas com célula vazia nas colunas indicadas. |
| `fill_empty` | `column`, `method` (`mean`, `median`, `most_common`, `value`), `value` | Preenche células vazias. `mean` e `median` só em colunas numéricas; `value` precisa caber no tipo da coluna. |
| `remove_columns` | `columns` | Remove colunas; não pode remover todas. |
| `convert_type` | `column`, `to` (`number`, `date`, `text`) | Converte a coluna; valores que não convertem ficam vazios e são contados. |
| `trim_text` | `columns` (lista ou vazio = todas de texto) | Tira espaços do começo e do fim; texto que fica vazio vira célula vazia. |

Uma limpeza é uma **receita**: uma lista ordenada de até 20 operações,
aplicadas em sequência. Cada operação é conferida contra as colunas que
existem naquele ponto da receita (por exemplo, não dá para preencher uma
coluna removida antes), e a receita inteira é recusada com `422` e a lista de
problemas se alguma operação não servir. Nada é gravado nesse caso.

Ficam de fora, de propósito:

- **filtrar linhas por condição** ("onde preço > 100"): precisaria de uma
  linguagem de expressões, que é exatamente a porta para injeção de código;
- **remover outliers**: é uma decisão de análise, não de limpeza; a pessoa
  já vê as anomalias e pode decidir depois;
- **renomear colunas, juntar datasets, criar colunas calculadas**: mudam a
  estrutura e merecem decisão própria.

### 3. A versão nova e o que ela guarda

Uma limpeza sempre parte de uma **versão base** (por padrão, a atual) e cria
a versão N+1. A base nunca é alterada. A migration 0013 acrescenta a
`dataset_versions`:

| Coluna | Para quê |
|---|---|
| `parent_version_id` | A versão de onde esta saiu (vazia na versão 1). |
| `status` | `processing`, `ready` ou `failed`; as versões que já existem ficam `ready`. |
| `error_message` | Motivo da falha, mostrado à pessoa. |
| `column_count`, `profile` | O perfil desta versão. A versão 1 recebe uma cópia do que hoje está em `datasets`. |
| `transformation_metadata` | A receita aplicada e, por operação, o que ela mudou de fato: linhas removidas, células preenchidas, valores que não converteram, colunas removidas. |
| `created_by` | Quem criou a versão. |

A **versão atual** de um dataset é a de maior número com status `ready`. As
colunas `row_count`, `column_count` e `profile` de `datasets` continuam
existindo como **cópia da versão atual**, atualizada na mesma transação em
que uma versão fica pronta. Assim, as listas e as telas que já leem essas
colunas não mudam, e a fonte da verdade de cada versão é a própria versão.

### 4. Execução

A limpeza segue o mesmo caminho do upload (ADR-0014):

1. `POST /datasets/{id}/versions` confere a receita, cria a versão com status
   `processing` e responde `202`;
2. uma tarefa em segundo plano lê o Parquet da versão base, aplica as
   operações, grava o Parquet novo, calcula o perfil e marca a versão como
   `ready`;
3. se algo falhar, a versão fica `failed` com a mensagem, e **o dataset
   continua `ready`** com a versão anterior. Ao ligar a API, versões que
   ficaram `processing` viram `failed`; o dataset não é tocado.

As operações rodam no processo da API, como a ingestão, porque são
operações vetorizadas do pandas com custo parecido com o dela (medido na
Fase 7: cerca de 2 GB e alguns segundos em 5 milhões de linhas). Uma limpeza
por dataset de cada vez (`409 version_in_progress`).

### 5. Escolher a versão

Para "não perder a anterior" ser verdade na prática, a pessoa escolhe a
versão onde precisa:

- a pré-visualização aceita `?version=N` (o padrão é a atual);
- `POST /analyses` aceita `dataset_version_id` opcional, que precisa ser uma
  versão `ready` do mesmo dataset (senão `422`); o padrão é a atual;
- o modelo treinado já guarda a versão usada e continua assim.

Não existe "apagar uma versão" nem "desfazer": versões são imutáveis e podem
ter análises e modelos ligados a elas. Para voltar atrás, a pessoa usa a
versão antiga. As versões são apagadas junto com o dataset, pela retenção
(ADR-0019), que já remove os arquivos de todas as versões.

### 6. API

| Método | Rota | Descrição |
|---|---|---|
| GET | `/datasets/{id}/versions` | Versões, da mais nova para a mais antiga, com status, linhas, colunas, versão base e o resumo da receita. |
| GET | `/datasets/{id}/versions/{number}` | Uma versão com o perfil e o resultado de cada operação. |
| POST | `/datasets/{id}/versions` | Body `{ base_version?, operations: [...] }`; `202` com a versão `processing`. `422` com `details.problems[]`; `409 version_in_progress`; `409 dataset_not_ready`; `409 too_many_versions`. |
| GET | `/datasets/{id}/preview?version=` | Já existe; ganha o parâmetro. |

Escopo do dono em todas (`404` para dataset alheio), CSRF nas que alteram, e
as rotas entram sozinhas no teste de cobertura da Fase 7. A criação conta no
limite `RATE_LIMIT_ANALYSES_PER_HOUR`, como a ADR-0019 já previa para a
limpeza, e grava `dataset.version_created` na auditoria.

### 7. Limites novos

| Variável | Padrão | O que limita |
|---|---|---|
| `DATASET_MAX_VERSIONS` | 20 | Versões por dataset; cada versão é um Parquet inteiro no disco. |
| `CLEANING_MAX_OPERATIONS` | 20 | Operações numa receita. |

### 8. Tela

Na página do dataset:

- uma aba **Versions** com a lista (número, data, linhas × colunas, de qual
  versão saiu, operações aplicadas e status), atualizada sozinha enquanto uma
  versão processa;
- o botão **Clean data** abre um editor da receita: a pessoa adiciona
  operações, escolhe colunas e métodos, e o editor mostra o que o perfil da
  versão base **já sabe** (por exemplo, "12 repeated rows", "3 empty cells in
  price"). Nenhum número é estimado: o que a operação mudou de fato aparece
  na versão pronta, calculado pelo Python;
- antes de criar, um diálogo de confirmação lista as operações, em ordem;
- um seletor de versão na aba **Rows** e no formulário **Run analysis**.

Todas as telas com os estados de carregamento, vazio, sucesso, erro e
desabilitado.

### 9. Entrega

Ramos em sequência, cada um com testes e mesclado na `develop`:

1. `feature/dataset-versions`: migration 0013, status por versão,
   recuperação ao ligar, versão atual, `?version=` e `dataset_version_id`;
2. `feature/cleaning-operations`: o catálogo, a validação da receita e a
   aplicação, com testes unitários de cada operação em dados conferidos à
   mão (por exemplo, a média de 10, 20 e 40 preenche com 23,33);
3. `feature/cleaning-api`: rotas, tarefa em segundo plano, limites,
   auditoria e testes de integração (base intacta, falha deixa o dataset
   `ready`, versão alheia `404`, receita inválida não grava nada);
4. `feature/cleaning-ui`: aba de versões, editor, confirmação e seletores;
5. `test/e2e-cleaning`: o fluxo 4 da ADR-0019 com axe, e a documentação
   (`api-overview.md`, `data-model.md`, `limits.md`, critérios de aceitação
   e o capítulo do guia).

## Alternativas consideradas

- **Limpeza como ferramenta do Data Engineer dentro das análises:** o LLM
  planejaria a limpeza. Exige aprovação humana no meio da análise e retomar
  análises pausadas, que o motor simples não faz (ADR-0015, ADR-0017), e
  daria ao LLM o poder de alterar dados.
- **Limpeza "no lugar", sobrescrevendo a versão:** mais simples, mas apaga a
  origem de análises e modelos já feitos e quebra a reprodutibilidade
  prometida pela ADR-0007.
- **Uma linguagem de transformações (filtros e fórmulas):** muito mais
  poderosa, mas exige interpretar texto da pessoa; o catálogo fechado é
  seguro e cobre os problemas que o perfil já aponta.
- **Rodar a receita na hora, dentro do pedido:** evita a tarefa em segundo
  plano, mas uma receita em 5 milhões de linhas leva dezenas de segundos e
  passaria do tempo de um pedido HTTP comum.
- **Mostrar uma prévia calculada antes de criar:** seria rodar a receita duas
  vezes. Os números do perfil da base já orientam a escolha, e a versão
  pronta mostra o resultado exato.

## Consequências

- **Positivas:** fecha o item 3.5 do backlog, o critério de aceitação 5 e o
  fluxo 4 da ADR-0019; cada versão é rastreável (de onde veio e o que mudou)
  e reproduzível; nenhuma operação executa texto vindo da pessoa ou do LLM.
- **Negativas:** cada versão ocupa um Parquet inteiro no disco (limitado por
  `DATASET_MAX_VERSIONS`); o perfil passa a existir em dois lugares
  (`datasets` como cópia da versão atual), com a regra de atualizar os dois
  na mesma transação; o catálogo não resolve casos que pedem filtros por
  condição.
- **Riscos:** `convert_type` pode deixar muitos valores vazios se a pessoa
  escolher o tipo errado; o resultado mostra quantos, e a versão base fica
  intacta. Uma limpeza em datasets muito grandes ocupa memória no processo
  da API, como a ingestão; o limite de linhas do upload continua valendo.
- **Fora desta entrega:** sugestões de limpeza pelo LLM, filtros por
  condição, remoção de outliers, renomear e juntar colunas, apagar versões.
