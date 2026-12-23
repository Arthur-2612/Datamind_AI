# ADR-0022 — Site em português e em inglês, e redesenho das telas

- **Status:** Aceita (aprovada pelo dono do projeto em 2026-12-23)
- **Data:** 2026-12-23

## Contexto

O dono do projeto pediu que o DataMind possa ser usado **inteiro** em
português ou em inglês, à escolha da pessoa, e que o frontend seja melhorado
em todas as telas.

Hoje tudo está em inglês, e o texto vem de dois lugares:

1. **A interface** (botões, menus, títulos, estados vazios): cerca de 580
   textos em 104 arquivos `.tsx`. Datas e números são formatados com
   `Intl` fixo em `"en"` (`src/lib/format.ts`).
2. **O backend**, que escreve texto que a tela só repete:
   - nos resultados das ferramentas (`Fact.label`, títulos de tabelas e
     gráficos, avisos), guardados prontos no banco, em inglês;
   - nas mensagens de erro da API (cerca de 33 no serviço), que já têm um
     `code` estável;
   - no relatório em PDF;
   - na interpretação escrita pelo modelo de linguagem, quando há chave
     configurada.

Os dados do usuário (nomes de colunas, valores, nome do arquivo) nunca são
traduzidos: são dados, não interface.

## Decisão

### 1. Interface: dicionário próprio, sem biblioteca nova

- `src/i18n/en.ts` e `src/i18n/pt.ts` guardam os textos. O tipo do
  dicionário em português é derivado do inglês, então o TypeScript **não
  compila** se faltar uma tradução.
- Um `LocaleProvider` e o gancho `useT()` entregam o texto certo; textos com
  números usam funções (`(n) => \`${n} linhas\``) em vez de uma linguagem de
  mensagens.
- `format.ts` passa a receber o idioma (`pt-BR` ou `en`) para datas,
  "há 11 horas", números (1.234,5 em português) e tamanhos.
- **Escolha do idioma:** na primeira visita, segue o navegador (`pt*` vira
  português, o resto inglês). A pessoa troca num seletor no cabeçalho, nas
  telas de entrada e nas configurações. A escolha fica salva no navegador,
  como o tema, e atualiza `<html lang>`.
- Por que não `next-intl`: resolveria, mas traz rotas por idioma, middleware
  e o formato ICU, conceitos que este projeto não precisa para dois idiomas.
  O dicionário próprio tem cerca de 60 linhas de código e é fácil de ler.

### 2. Resultados das análises: chave + parâmetros, traduzidos ao ler

- Cada `Fact`, título de tabela ou gráfico e aviso ganha um campo `key`
  opcional e `params` (por exemplo `key="repeated_rows"`,
  `params={"column": "preco"}`). O `label` em inglês continua sendo gravado.
- A API lê o idioma do cabeçalho `Accept-Language` e devolve o texto já
  traduzido por um catálogo Python (`app/i18n.py`). O PDF usa o mesmo
  catálogo.
- Trocar o idioma na tela traduz na hora as análises novas.
- **Limitação honesta:** análises feitas antes desta mudança não têm `key`.
  Elas continuam aparecendo em inglês, como foram gravadas. Não há migração
  que reescreva resultados antigos.

### 3. Erros da API

O frontend traduz pelo `code` que a API já devolve. Um código sem tradução
mostra a mensagem original em inglês.

### 4. Texto do modelo de linguagem

A interpretação é escrita **uma vez**, no idioma escolhido quando a análise
começa (o pedido leva o idioma; as instruções dos agentes dizem em que
língua responder). Trocar o idioma depois não reescreve esse texto: isso
custaria uma nova chamada paga ao modelo. A tela indica o idioma em que a
interpretação foi escrita. O conjunto de avaliação dos agentes (ADR-0019)
ganha casos em português.

### 5. Redesenho

Junto com a tradução, cada tela passa pelo padrão da visão geral (cartões,
títulos de seção com ícone, estados vazios com ação). Telas e textos que não
ajudam podem ser removidos ou fundidos. O documento
`docs/frontend/ui-architecture.md` é atualizado.

## Consequências

- Toda tela nova precisa de texto nos dois dicionários. O TypeScript cobra o
  frontend; um teste cobra o catálogo Python (toda `key` usada pelas
  ferramentas existe nos dois idiomas).
- Os testes de ponta a ponta continuam em inglês e ganham um caso que troca
  para português.
- Não muda o banco além de dois campos opcionais no JSON dos resultados, sem
  migração.
- Não há custo novo, nem serviço externo, nem dependência nova.

## Alternativas consideradas

- **Só traduzir a interface:** é mais rápido, mas os números das análises,
  o centro do produto, ficariam em inglês. Não atende "o site todo".
- **Gravar os resultados já no idioma de quem rodou:** é simples, mas a
  troca de idioma não traduziria nada que já existe.
- **Traduzir com o modelo de linguagem:** depende de chave e custa dinheiro,
  e pode alterar números (viola "ferramentas Python calculam").

## Notas de implementação

Registradas depois da aprovação, sem mudar a decisão acima:

- **Item 1:** não há `en.ts`. O texto em inglês é a própria chave e só
  `pt.ts` existe; o tipo das chaves vem dele, então o TypeScript continua
  recusando uma tradução que falte. As frases com números usam marcadores
  (`"{count} rows removed"`) em vez de funções.
- **Item 2:** em vez de gravar `key` e `params` em cada resultado, o
  catálogo Python usa a frase em inglês como chave e casa as frases com
  partes variáveis por modelos (`"Showing the {shown} strongest of {total}
  pairs."`). Resultado: nenhum campo novo no JSON, e as análises antigas
  também saem traduzidas (a limitação descrita no item 2 deixou de existir).
  Os nomes das colunas do dataset são protegidos e nunca mudam.
- **Item 3:** os códigos de erro são compartilhados por mensagens
  diferentes (por exemplo, quatro mensagens usam `dataset_not_ready`), então
  traduzir pelo código perderia informação. A API traduz a própria mensagem
  com o mesmo catálogo, e o `code` continua estável para quem integra.
- **Item 4:** o idioma da análise fica numa coluna `language` da tabela
  `analyses` (migração 0014), necessária para a tela dizer em que idioma a
  IA escreveu. Na conferência de números, o texto em português tem os
  números convertidos para o formato inglês antes da comparação.

