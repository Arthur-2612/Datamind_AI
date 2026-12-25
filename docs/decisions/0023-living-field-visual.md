# ADR-0023 — Novo visual: o campo de dados vivo

- **Status:** Aceita (aprovada pelo dono do projeto em 2026-12-25, com o mínimo de 1,8 s no carregamento)
- **Data:** 2026-12-25

## Contexto

O dono do projeto pediu um frontend que fuja do padrão: fundo que interage
com o site, carregamento marcante com o logo e liberdade para trocar a paleta.
O desenho foi feito no Figma e aprovado.

O visual aprovado contraria regras escritas em
`docs/frontend/ui-architecture.md` (menu lateral, movimento só de 120 a
180 ms, fundo azul, Geist e Bricolage) e parte da ADR-0012 (layout com menu
lateral). Por isso precisa desta decisão.

Fatos conferidos no código, que limitam o desenho:

- Um dataset pode ter até 5 milhões de linhas (`dataset_max_rows`).
- O perfil de uma coluna traz 10 faixas (números) ou os 5 valores mais comuns
  (categorias). Não traz o valor de cada linha.
- A listagem de análises não traz o achado de cada uma, só tipo, status e
  horários.
- O texto dos resultados chega traduzido pela API e não tem um código estável
  (ADR-0022, notas de implementação).

## Decisão

### 1. O fundo é o dataset

- Um `<canvas>` atrás de todas as telas desenha quadradinhos. Eles se afastam
  do ponteiro, ondulam ao clicar ou digitar e mudam de forma a cada tela.
- **Numa tela com dados, cada quadradinho representa linhas de verdade.** Até
  6.000 no computador e 3.000 no celular. Acima disso, a escala sobe em passos
  de 1, 2, 5, 10, 20, 50... e a tela mostra a legenda "1 quadradinho = N
  linhas". Com 5 milhões de linhas, são 5.000 quadradinhos de 1.000 linhas.
- O desenho não promete mais do que o dado tem: a coluna numérica aparece em
  10 faixas, e o que passa dos 5 valores mais comuns vira "outros".
- **Numa tela sem dados** (login, carregamento, listas), os quadradinhos são só
  desenho: formam o logo ou descansam embaixo, sem número nem legenda.
- O canvas é `aria-hidden`. Todo número também existe como texto ou tabela.

| Tela | Forma | De onde vem |
|---|---|---|
| Entrada e carregamento | O "D" do logo | Só desenho |
| Visão geral | Histograma do dataset pronto mais recente | `/overview` e `/datasets/{id}` |
| Dataset | Distribuição da coluna escolhida, com quartis e células vazias | `/datasets/{id}` |
| Análise rodando | Linhas do dataset e, ao lado, as incomuns já encontradas | Eventos ao vivo e `/analyses/{id}` |
| Resultado de modelo | Previsto e real das linhas de teste | `/analyses/{id}` |
| Agentes | Uma figura por especialista | Só desenho; os números vêm de `/agents` |

**Nenhuma mudança no backend.** Os achados da lista de análises recentes vêm
do detalhe das 5 análises, pedido depois que a tela já apareceu (40 KB
comprimidos no exemplo medido). Para achar um número no resultado, o frontend
procura o rótulo nos dois idiomas. Se não encontrar, não mostra nada.

### 2. Movimento com limite

- **O fundo para sozinho 5 segundos depois da última ação** e quando a aba
  está escondida. Isso atende à WCAG 2.2.2 e poupa bateria. Ele volta quando a
  pessoa mexe.
- A varredura da análise só anda enquanto um passo está rodando de verdade.
- Com "reduzir movimento" no sistema, tudo aparece pronto e parado.
- Configurações ganha "Movimento do fundo: ligado ou desligado", salvo no
  navegador, como o tema.

### 3. Carregamento

- Os quadradinhos soltos entram pela esquerda, montam o "D", a linha do
  gráfico é traçada e linhas organizadas saem pela direita. Sem porcentagem:
  não sabemos quanto falta.
- **Ao entrar na conta ou abrir o site, a animação roda por pelo menos 1,8 s**,
  mesmo que os dados já tenham chegado, para o "D" se completar. Um clique ou
  uma tecla pula. É o único momento em que o site espera por beleza.
- Nas trocas de tela não há espera: o fundo se rearranja enquanto os dados
  chegam.

### 4. Navegação embaixo

- O menu lateral sai. Um menu flutuante embaixo traz as mesmas 7 seções, com
  um histograma que sobe na seção atual e sob o ponteiro. No celular ele ocupa
  a largura toda e rola para o lado.
- Configurações continua no menu da conta, onde já existe.
- Continua sendo `<nav aria-label="Main">` com `aria-current`. A página reserva
  espaço embaixo para o menu nunca cobrir o item em foco.

### 5. Cor, letra e forma

- **Paleta viridis**, a escala padrão do matplotlib, feita para leitura por
  daltônicos: fundo berinjela (`#220730`) com amarelo (`#fde725`) à noite;
  fundo verde bem claro (`#edf2ec`) com berinjela (`#440154`) de dia. Todos os
  pares de texto medidos passam de 4,5:1; o menor é 4,95:1.
- Sucesso, aviso e erro mantêm cores próprias, com ícone e texto.
- **Unbounded** nos títulos e números grandes, **Onest** no texto. As duas têm
  licença OFL e são servidas pelo próprio site (`@fontsource-variable`), o que
  mantém a CSP. Geist e Bricolage saem.
- Botões e campos têm o lado esquerdo reto e o direito redondo, como o "D".

### 6. Como é feito

- Sem biblioteca gráfica nova. Uma pasta `src/components/field/` com três
  partes: o motor (física e desenho), as formas (funções puras que transformam
  números em posições, testáveis sem tela) e o componente React.
- As cores continuam em `tokens.css`; o motor lê de lá.
- Os gráficos do Plotly, com a tabela embaixo, ficam. Só mudam de cor.

### 7. O que não muda

Nenhum dado fictício; atividade dos agentes só de eventos reais; estados de
carregando, vazio, erro e sucesso em toda tela; português e inglês; uso
completo por teclado; status nunca só pela cor; testes de contraste e de
acessibilidade.

## Consequências

- O `ui-architecture.md` é reescrito nas partes de identidade, tokens, layout e
  movimento. A skill `.claude/skills/frontend-design` também é atualizada: hoje
  ela pede um visual neutro, inspirado em Linear e Vercel.
- Os testes do menu lateral recolhível são trocados pelos do menu novo. Os
  testes de ponta a ponta que clicam no menu "Main" continuam valendo.
- Projetos, Modelos, Relatórios, Configurações e Espaço de trabalho não foram
  desenhados no Figma. Eles seguem este sistema e serão mostrados em capturas.
- O protótipo ficou perto de 60 quadros por segundo com 5.177 quadradinhos no
  ambiente de teste. **Ainda não foi medido num celular de verdade.** Se ficar
  lento, o limite de quadradinhos baixa.
- Achar números pelo rótulo é frágil: se o backend mudar o texto, o destaque
  some (nunca mostra errado). Um teste de ponta a ponta cobre isso.
- Não há custo novo nem serviço externo.

## Ordem de entrega

Cada etapa termina com os testes passando:

1. Cores, letras, forma dos componentes e motor do campo.
2. Menu novo, cabeçalho e carregamento.
3. Telas de entrada.
4. Visão geral e dataset.
5. Análise ao vivo, resultado e agentes.
6. Projetos, modelos, relatórios, configurações e espaço de trabalho.
7. Documentos, guia de aprendizado e revisão em computador, tablet e celular.

## Alternativas consideradas

- **Trocar só as cores e manter o layout:** é mais barato, mas continua com
  cara de padrão, que é o que o dono quer evitar.
- **Three.js ou WebGL:** aguenta mais partículas, mas soma uma dependência
  grande e conceitos de 3D. No protótipo, o canvas 2D já bastou.
- **Campo só na tela de entrada:** é mais simples, mas o fundo deixaria de
  mostrar os dados, que é a ideia central.
- **Carregamento sem tempo mínimo:** é mais rápido, mas a animação apenas
  piscaria sempre que os dados da conta chegassem depressa.
- **Campo `headline` na API de análises:** evitaria 5 pedidos, mas exige mudar
  o backend e o banco para um ganho pequeno.

## Notas de implementação

Registradas em 2026-12-25, ao fim das 7 etapas. Nenhuma muda uma decisão.

- **Distribuição da coluna (tela do dataset):** o contorno é suavizado, mas a
  contagem de cada faixa é exata, e a tela diz isso. As células vazias formam
  um grupo à parte, na cor do texto, fora da escala de valores.
- **Descanso:** nas telas sem dados, alguns quadradinhos ficam soltos no fundo
  e dois montes pequenos ficam nos cantos de baixo, ao lado do menu. No celular
  os soltos ficam só na metade de baixo, para não passar atrás do texto.
- **Previsto e real:** quando os valores se amontoam perto de zero, os dois
  eixos usam raiz quadrada, com as marcas escritas nos valores reais.
- **Título da análise:** ao terminar, o título da página vira o achado, e o
  tipo da análise passa para a linha de baixo. Um erro que é só sobra de
  arredondamento (menor que 1e-9) não entra no título.
- **Cores dos gráficos:** as cinco se distinguem com daltonismo simulado, mas
  algumas são mais claras do que se costuma recomendar para gráficos. Foi de
  propósito, para manter a viridis; legenda e tabela completam a leitura.
- **Agentes:** o texto repete a cor da faixa atrás dele. Assim nenhum
  quadradinho passa sob as letras, e o axe consegue medir o contraste.
- **Testes de ponta a ponta:** rodam com "reduzir movimento".
  `e2e/opening.spec.ts` cobre a abertura animada, e `e2e/analyses.spec.ts`
  confere o achado nos dois idiomas.
- **Ainda não medido:** a fluidez num celular de verdade.
