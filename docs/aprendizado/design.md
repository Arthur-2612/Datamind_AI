# A identidade visual do DataMind

O visual do site foi refeito para ter cara própria, sem mudar nenhuma regra
nem nenhum número. Este capítulo explica as três ideias que fazem isso
funcionar em todas as telas de uma vez.

| O quê                     | Onde                                                  |
| ------------------------- | ----------------------------------------------------- |
| Cores (tokens)            | `frontend/src/styles/tokens.css`                      |
| Fontes, tamanhos, utilidades | `frontend/src/styles/globals.css`, `frontend/src/app/layout.tsx` |
| Leituras (números grandes) | `frontend/src/components/ui/stat-list.tsx`           |
| Vitrine da tela de entrada | `frontend/src/features/auth/components/auth-layout.tsx`, `pipeline-schematic.tsx` |
| Regras do design          | `docs/frontend/ui-architecture.md`                    |

---

## 1. Tokens: mudar uma vez, mudar em todo lugar

Nenhum componente escreve uma cor como `#f6b04a`. Eles usam **nomes**:
`bg-surface`, `text-fg-muted`, `bg-primary`. Os nomes viram cores num arquivo
só, o `tokens.css`:

```css
[data-theme="dark"] {
  --bg: #0b0f1e;       /* fundo azul-meia-noite */
  --primary: #7c8cff;  /* azul-lavanda, a cor do "Mind" no logo */
}
```

Por isso o redesenho trocou as cores do site inteiro mexendo em poucas
linhas. O tema claro é o mesmo conjunto de nomes com outros valores.

### O teste que protege quem lê

Cor bonita que ninguém consegue ler não serve. O `tokens.test.ts` calcula o
**contraste** (a fórmula do WCAG, a norma de acessibilidade da web) de cada
cor de texto sobre cada fundo, nos dois temas, e falha se ficar abaixo de
4,5:1. Escolher a paleta foi tentar cores até os 54 testes passarem.

---

## 2. Duas fontes, cada uma com seu trabalho

- **Geist**: o texto da interface. É uma fonte neutra, ótima para ler muita
  informação pequena.
- **Bricolage Grotesque**: títulos e números de medida (a classe
  `type-display`). Tem personalidade e um eixo de **tamanho óptico**
  (`opsz`): em tamanhos grandes o desenho fica mais justo e elegante.

A Bricolage vem do pacote `@fontsource-variable/bricolage-grotesque` e é
servida **pelo próprio site**. Não dava para carregá-la do Google Fonts: a
política de segurança (CSP, Fase 7) só deixa a página carregar arquivos do
próprio endereço.

O componente `StatList` junta as duas: rótulo pequeno em Geist em cima,
número grande em Bricolage embaixo, com traços finos separando as leituras,
como num painel de instrumento. Ele só mostra os números; quem calcula
continua sendo o Python no servidor.

---

## 3. Uma animação que respeita quem não quer movimento

Na tela de entrada, uma linha azul percorre o fluxo dos agentes uma vez e
acende cada etapa ao passar. Ela é feita só com CSS, sem JavaScript:

1. A linha é um `<path>` do SVG com `pathLength={1}`: para o navegador, o
   comprimento dela passa a ser 1, seja qual for o tamanho real.
2. `stroke-dasharray: 1` e `stroke-dashoffset: 1` deixam a linha "escondida"
   (o tracejado começa todo fora).
3. A animação leva o `stroke-dashoffset` de 1 a 0: a linha vai sendo
   desenhada.
4. Cada etapa tem um `animation-delay` calculado pelo momento em que a linha
   chega nela (`litAt`), e muda a borda para a cor de destaque.

Algumas pessoas sentem enjoo ou se distraem com movimento e pedem ao sistema
operacional para reduzi-lo. O CSS lê isso com
`@media (prefers-reduced-motion: reduce)`, e aí o desenho aparece direto no
estado final.

O desenho explica a **arquitetura**. Ele não finge que uma análise está
rodando: atividade de agente na tela só aparece quando vem de eventos reais
do servidor.

---

## Para praticar

1. Em `tokens.css`, troque `--primary` do tema escuro por `#ff00ff` e rode
   `pnpm test src/styles/tokens.test.ts`. Quais testes falham, e por quê?
   (Desfaça depois.)
2. No sistema operacional, ative "reduzir movimento" e abra `/login`. O que
   muda?
3. Abra uma análise e procure os números grandes: em que componente eles
   estão?

## Movimento e interações

As animações do DataMind são feitas só com CSS do navegador, sem biblioteca
de animação. Os efeitos ficam em `frontend/src/styles/globals.css` como
*utilities* do Tailwind: uma classe como `spotlight` ou `lift` funciona como
qualquer outra classe.

| Efeito | Onde aparece | Como funciona |
|---|---|---|
| `spotlight` (holofote) | Cartões de projeto, contadores, agentes, tipos de análise | Um gradiente radial é desenhado num pseudo-elemento (`::before`) na posição do ponteiro. Um segundo gradiente, recortado com `mask`, acende só a borda. |
| `lift` | Cartões clicáveis | `transform: translateY(-3px)` e uma sombra colorida ao passar o ponteiro |
| `sheen` | Botão principal | Uma faixa de luz atravessa o botão (`translateX`) |
| `link-grow` | Links de texto | O sublinhado é um `background-image` cuja largura vai de 0% a 100% |
| Pílula do menu | Menu lateral | Um único elemento mede a posição do item ativo e desliza até ele |
| Troca de tema | Botão sol/lua | View Transitions API: a tela nova se abre num círculo a partir do botão |
| Entrada de página | Todas as páginas internas | `app/(app)/template.tsx` monta de novo a cada navegação e os blocos sobem em cascata |

**Curvas de movimento (*easing*):** a velocidade de uma animação ao longo do
tempo. `--ease-out-expo` começa rápida e pousa devagar, e soa "caro". Já
`--ease-spring` passa um pouco do ponto e volta, como uma mola.

**Um ouvinte só:** o brilho precisa saber onde está o ponteiro. Em vez de
cada cartão ouvir o mouse, o `SpotlightTracker` ouve o documento inteiro, acha
o cartão sob o ponteiro e grava a posição nas variáveis CSS `--spot-x` e
`--spot-y`. O `requestAnimationFrame` limita o cálculo a um por quadro da tela.

**Acessibilidade:** quem liga "reduzir movimento" no sistema recebe tudo
parado (`@media (prefers-reduced-motion: reduce)`). Os testes de
acessibilidade esperam as animações terminarem antes de medir o contraste,
porque um texto que ainda está aparecendo fica semitransparente.
