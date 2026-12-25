# A identidade visual: o campo de dados vivo

O site tem um fundo feito de quadradinhos. Na visão geral e na página de um
dataset, **cada quadradinho é uma linha do seu arquivo** (ou várias, se o
arquivo for grande). Eles se afastam do ponteiro, ondulam quando você clica e
se reorganizam a cada tela. Este capítulo explica como isso funciona.

| O quê                          | Onde                                                |
| ------------------------------ | --------------------------------------------------- |
| Decisão e motivos              | `docs/decisions/0023-living-field-visual.md`         |
| Motor (física e desenho)       | `frontend/src/components/field/engine.ts`            |
| Formas (números viram posições) | `frontend/src/components/field/data-shapes.ts`       |
| Quantas linhas cada um vale    | `frontend/src/components/field/scale.ts`             |
| O lado React                   | `frontend/src/components/field/field.tsx`            |
| Cores                          | `frontend/src/styles/tokens.css`                    |
| Abertura com o logo            | `frontend/src/features/auth/components/workspace-loading.tsx` |
| Menu de baixo                  | `frontend/src/components/layout/bottom-nav.tsx`      |

---

## 1. O que é um `<canvas>`

Quase tudo numa página é HTML: cada botão é um elemento que o navegador
conhece. Se cada quadradinho fosse um elemento, seriam 6.000, e o navegador
engasgaria.

O `<canvas>` é uma tela em branco. O código pinta retângulos nela e o
navegador só guarda os pixels. É rápido, mas tem um preço: quem usa leitor de
tela não "vê" nada ali. Por isso o canvas é `aria-hidden` (escondido do leitor)
e **todo número que ele desenha também está escrito em texto ou tabela**.

## 2. Uma mola para cada quadradinho

Cada quadradinho tem uma posição, uma velocidade e um **lugar** para onde quer
ir. A cada quadro (cerca de 60 por segundo), o motor faz três contas:

```ts
let ax = (targetX + Math.sin(clock * 0.0007 + phase[i]!) * sway - x[i]!) * pull;
vx[i] = (vx[i]! + ax) * 0.83;
x[i]! += vx[i]!;
```

1. **Puxão:** quanto mais longe do lugar, mais forte (é assim que uma mola
   funciona). O `Math.sin` faz cada um balançar um pouquinho.
2. **Velocidade:** soma o puxão e perde 17%. É o atrito: sem ele, o
   quadradinho ficaria indo e voltando para sempre.
3. **Posição:** anda conforme a velocidade.

O ponteiro do mouse é só mais um empurrão somado em `ax`.

O truque mais importante: **trocar de tela só troca os lugares**. Ninguém é
criado nem apagado. Por isso o logo da abertura vira o histograma da visão
geral na sua frente.

## 3. Números viram posições

Uma **forma** é uma lista de lugares. Quem monta a lista é uma função pura:
recebe números, devolve posições e não mexe em mais nada. Isso a torna fácil de
testar sem abrir o navegador (`field.test.ts`).

De onde vêm os números? Do perfil que o **Python calculou** quando o arquivo
foi enviado: 10 faixas para colunas numéricas, os 5 valores mais comuns para
categorias. O site não calcula nada novo. Em `bands.ts`, o que passa dos 5
valores vira "outros", e a soma das faixas é sempre o total de linhas.

### E se o arquivo tiver 5 milhões de linhas?

A tela aguenta 6.000 quadradinhos (3.000 no celular). A função `rowsPerCell`
sobe a escala em passos redondos até caber:

```ts
for (let power = 1; ; power *= 10) {
  for (const step of [1, 2, 5]) {
    const rowsEach = step * power;
    if (rows / rowsEach <= limit) return rowsEach;
  }
}
```

Com 5.177 linhas no computador, cada quadradinho é 1 linha. No celular, cada um
vale 2, e a tela escreve isso. Com 5 milhões, vale 1.000.

## 4. Como uma tela usa o fundo

A tela não fala com o canvas. Ela põe um `<FieldSlot shape={...}>` onde quer o
desenho. O slot ocupa espaço no layout como qualquer `div`; o campo mede a
caixa dele e leva os quadradinhos até lá.

Só existe **um** canvas para o site inteiro, criado pelo `FieldProvider`. É por
isso que os quadradinhos continuam os mesmos quando você muda de página.

## 5. Saber a hora de parar

Movimento que nunca para cansa, gasta bateria e atrapalha quem tem enjoo ou
dificuldade de atenção. Três regras:

- O fundo **para 5 segundos** depois da sua última ação. É a norma de
  acessibilidade WCAG 2.2.2.
- Se o sistema operacional pede "reduzir movimento", tudo aparece pronto.
- Em **Configurações**, "Movimento do fundo" desliga de vez. A escolha fica no
  navegador (`localStorage`), como a do tema.

As duas últimas passam por uma função só, `useStill()`. Quem anima alguma coisa
pergunta a ela primeiro.

## 6. A abertura

Quando você entra, os quadradinhos soltos montam o "D" do logo, a linha do
gráfico é traçada e fileiras organizadas saem pela direita. É a história do
produto: dado bagunçado entra, dado organizado sai.

- Ela dura no mínimo 1,8 segundo para o "D" se completar. Clicar pula.
- **Não tem porcentagem.** O navegador não sabe quanto falta, e o projeto não
  mostra número que não mediu.
- Durante a animação, a página já está montada por baixo, invisível, buscando
  os dados. Assim a espera não atrasa nada.

## 7. Tokens: mudar uma vez, mudar em todo lugar

Nenhum componente escreve uma cor como `#fde725`. Eles usam **nomes**:
`bg-surface`, `text-fg-muted`, `bg-primary`. Os nomes viram cores num arquivo
só, o `tokens.css`:

```css
--bg: #220730;
--primary: #fde725;
```

O tema claro é o mesmo conjunto de nomes com outros valores. O motor do campo
lê as cores dali também.

### Por que essas cores

É a **viridis**, a escala padrão do matplotlib, que você vai encontrar em
qualquer curso de ciência de dados. Ela vai do berinjela (valor baixo) ao
amarelo (valor alto) **sempre clareando**. Por isso funciona para daltônicos e
até impressa em preto e branco. No fundo do site, a cor significa alguma coisa:
quanto mais amarelo (à noite), maior o valor.

### O teste que protege quem lê

O `tokens.test.ts` calcula o **contraste** de cada cor de texto sobre cada
fundo, nos dois temas, e falha se ficar abaixo de 4,5:1, o mínimo da norma.

## 8. A forma do "D"

O logo é um "D": reto à esquerda, redondo à direita. Botões, campos e painéis
repetem essa forma com uma classe:

```css
border-radius: 4px var(--d, 22px) var(--d, 22px) 4px;
```

São os quatro cantos, no sentido do relógio, a partir do de cima à esquerda.
`--d` é uma **variável CSS**: cada tamanho de botão põe nela a metade da sua
altura, e o lado direito vira um meio círculo exato.

As fontes são a **Unbounded** (títulos e números grandes) e a **Onest**
(texto). As duas são servidas pelo próprio site, porque a política de segurança
(CSP, Fase 7) só deixa carregar arquivos do próprio endereço.

---

## Para praticar

1. Em `engine.ts`, troque o `0.83` por `0.95` nas duas linhas da velocidade e
   abra a visão geral. O que mudou, e por quê? (Desfaça depois.)
2. Quantas linhas valeria cada quadradinho num arquivo de 40 mil linhas, no
   computador e no celular? Faça a conta pela função e confira escrevendo um
   teste em `field.test.ts`.
3. Em `tokens.css`, troque `--primary` do tema escuro por `#5a2a80` e rode
   `pnpm test src/styles/tokens.test.ts`. Quais testes falham?
4. Desligue o movimento em Configurações e recarregue a página. O que acontece
   com a abertura? Ache a linha de `useIntro` que decide isso.
