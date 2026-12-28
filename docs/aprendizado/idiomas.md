# O site em português e em inglês (ADR-0022)

Este capítulo explica como o DataMind mostra **tudo** em português ou em
inglês: os botões, as datas, os números e também os resultados que o
servidor calcula. Leia com os arquivos abertos.

## 1. A palavra difícil: i18n

"i18n" é a abreviação de *internationalization* (um "i", 18 letras, um "n").
Quer dizer preparar o programa para funcionar em várias línguas. O trabalho
tem três partes:

1. **Textos fixos** da interface ("Cancelar", "Projetos").
2. **Formatos**: em português, mil e duzentos e trinta e quatro vírgula cinco
   se escreve `1.234,5`; em inglês, `1,234.5`. Datas também mudam.
3. **Textos que vêm do servidor**: rótulos de resultados ("Linhas
   repetidas"), mensagens de erro, o PDF.

Uma regra vale para tudo: **dados do usuário nunca são traduzidos**. Uma
coluna chamada `preco` continua `preco`; um valor `Norte` continua `Norte`.

## 2. Como a pessoa escolhe

- Na primeira visita, vale o idioma do navegador: o navegador manda o
  cabeçalho `Accept-Language` em todo pedido (`pt-BR,pt;q=0.9` num Chrome em
  português). Começou com `pt`, é português; senão, inglês.
- Os botões **EN | PT** ficam no topo das telas, na entrada e em
  Configurações. A escolha vai para um **cookie** chamado `dm-locale`.
- O cookie vale por um ano e é enviado em todo pedido, para o Next.js e para
  a API. Assim os dois sabem o idioma sem perguntar de novo.

Arquivos: `frontend/src/i18n/locale.ts` (`pickLocale`) e
`backend/app/i18n.py` (`pick_locale`): a mesma regra nos dois lados.

## 3. Frontend: o texto em inglês é a chave

Em vez de inventar nomes como `projects.empty.title`, o próprio texto em
inglês é a chave:

```tsx
const { t } = useI18n();
<Button>{t("Cancel")}</Button>
```

O dicionário `frontend/src/i18n/pt.ts` diz como cada frase fica em
português:

```ts
export const pt = {
  "Cancel": "Cancelar",
  "Use at least {count} characters.": "Use pelo menos {count} caracteres.",
  ...
} as const;
export type MessageKey = keyof typeof pt;
```

Por que isso é bom:

- **O TypeScript confere tudo.** `t()` só aceita uma `MessageKey`. Se alguém
  escreve `t("Cancle")` ou cria um texto novo sem pôr no dicionário, o
  `pnpm typecheck` falha. É impossível esquecer uma tradução.
- **Partes que variam** ficam entre chaves: `t("Use at least {count}
  characters.", { count: 12 })`. Um teste confere que a frase em português
  tem os mesmos `{marcadores}` que a inglesa.
- **Em inglês não há dicionário**: a chave já é o texto.

`useI18n()` também entrega `fmt`, os formatadores de `src/lib/format.ts`
já no idioma certo (`fmt.formatNumber(1234.5)` dá `1.234,5` em português).
Eles usam o `Intl` do próprio navegador, sem biblioteca.

### O servidor também desenha no idioma certo

As páginas do Next.js são montadas primeiro no servidor. O `layout.tsx` lê o
cookie (`getLocale()` em `src/i18n/server.ts`) e já manda o HTML em
português, com `<html lang="pt-BR">`. Sem isso, a página piscaria em inglês
antes de trocar. O título da aba vem de `generateMetadata()` em cada
`page.tsx`.

### Trocar o idioma

`setLocale("pt")` (em `src/i18n/index.tsx`):

1. troca o idioma na tela na hora;
2. grava o cookie e o `lang` do `<html>`;
3. avisa o `Providers` (`src/app/providers.tsx`), que pede de novo todos os
   dados à API (`queryClient.invalidateQueries()`) e manda o servidor
   redesenhar (`router.refresh()`). É assim que os resultados calculados
   também mudam de idioma.

## 4. Backend: traduzir na hora de responder

As ferramentas Python escrevem em inglês: "Repeated rows", "Showing the 20
strongest of 45 pairs.". Isso é gravado no banco assim e **não muda**.

Quando a API responde, ela traduz uma cópia com o catálogo
`backend/app/i18n.py`. O catálogo também usa a frase em inglês como chave:

```python
PT = {
    "Repeated rows": "Linhas repetidas",
    "Showing the {shown} strongest of {total} pairs.": (
        "Mostrando os {shown} pares mais fortes de {total}."
    ),
}
```

A função `localize(texto, "pt")`:

1. procura a frase exata;
2. se não acha, tenta casar com um **modelo** (a frase com `{marcadores}`
   vira uma expressão regular). "Showing the 20 strongest of 1,234 pairs."
   casa com o modelo acima, com `shown=20` e `total=1,234`;
3. monta a frase em português e troca o formato dos números: `1,234` vira
   `1.234`;
4. se nada casar, devolve o texto como está. É melhor mostrar em inglês do
   que inventar uma tradução.

Vantagens dessa escolha:

- nada muda no banco, e as análises antigas também saem traduzidas;
- trocar o idioma na tela traduz na hora, sem rodar a análise de novo.

### Protegendo os dados do usuário

`localize` recebe `protected`: os nomes das colunas do dataset. Um texto
protegido nunca muda. Assim, se alguém tem uma coluna chamada `Rows`, ela
continua `Rows` (e não vira "Linhas"), mesmo dentro de uma frase:
"Distribution of Rows" vira "Distribuição de Rows".

As células das tabelas são dados e não são traduzidas, com uma exceção: as
colunas que a própria ferramenta preenche, como o nome do modelo ("Random
forest") ou a gravidade ("high"). Essa lista fica em
`backend/app/analysis/localize.py` (`TOOL_VALUE_COLUMNS`).

Os valores soltos do resultado seguem a mesma ideia: só os da lista
`TOOL_VALUE_FACTS` são traduzidos. Repare que a lista diz o que **pode** mudar,
e não o que deve ficar igual. Se alguém criar uma ferramenta e esquecer a lista,
o pior que acontece é uma palavra sair em inglês. Na lógica contrária, um "Yes"
dos dados viraria "Sim" sem ninguém perceber, e foi isso que aconteceu na
primeira versão.

Palavras soltas como "high" ou "month" ficam num dicionário separado
(`PT_WORDS`), usado só onde se sabe que o texto veio de uma ferramenta. Uma
categoria `high` nos dados do usuário fica como está.

### Onde a tradução acontece

- Análises e relatórios: `app/api/v1/analyses.py`, `reports.py` (com o PDF).
- Datasets (alertas de qualidade e erros de processamento): `datasets.py`.
- Agentes, modelos e previsões: `agents.py`, `ml_models.py`.
- **Erros**: o tratador de erros (`app/core/errors.py`) traduz a mensagem de
  toda resposta de erro. O `code` (por exemplo `project_not_found`) não muda.

Cada rota recebe o idioma pela dependência `RequestLocale`
(`app/api/deps.py`), que lê o cookie ou o `Accept-Language`.

### O teste que impede esquecer

`backend/tests/unit/test_i18n.py` roda o plano padrão de cada tipo de
análise num dataset de exemplo e confere que **toda** frase escrita pelas
ferramentas tem tradução. Uma ferramenta nova com texto sem tradução quebra
o teste.

## 5. O texto do modelo de linguagem

Quando há uma chave de LLM, ele escreve o plano, as explicações e o resumo.
Esse texto **não é traduzido depois**: seria uma nova chamada paga, e uma
tradução automática poderia mudar números.

Então a análise grava o idioma em que foi pedida (coluna `language` da
tabela `analyses`), e as instruções dos agentes dizem em que língua escrever
(`in_language()` em `app/analysis/agents.py`). Se a pessoa depois troca o
idioma da tela, a análise avisa: "A IA escreveu esta análise em português".

A conferência dos números continua valendo. Em português o LLM escreve
`0,45`; sem cuidado, o conferidor leria "0" e "45" como dois números. A
função `english_numbers()` (`app/analysis/report.py`) reescreve os números
do texto em português no formato inglês antes de conferir.

O conjunto de avaliação v2 (`backend/evals/v2/cases.yaml`) repete os casos
do v1 e acrescenta casos em português, inclusive o de instruções escondidas
nos dados.

## 6. Como acrescentar um texto novo

- **Na tela:** escreva `t("Seu texto")`. O TypeScript vai reclamar; acrescente
  a frase em `frontend/src/i18n/pt.ts` com a tradução.
- **No backend:** escreva a frase em inglês como sempre e acrescente-a ao
  `PT` de `backend/app/i18n.py`. Partes que variam viram `{marcadores}`. Rode
  `uv run pytest tests/unit/test_i18n.py`.

## 7. Como testar à mão

1. Entre no site e clique em **PT** no topo.
2. Abra uma análise: os títulos, rótulos e notas estão em português; os
   nomes das colunas do seu arquivo, não.
3. Baixe o PDF: ele também sai em português.
4. Com o navegador em português e sem cookie (janela anônima), a primeira
   página já abre em português.
