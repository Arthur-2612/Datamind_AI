# Frontend — arquitetura de interface e design system

> Decisões base: [ADR-0012](../decisions/0012-frontend-architecture.md)
> (tecnologia) e [ADR-0023](../decisions/0023-living-field-visual.md) (visual).

## 1. Princípios

- **O fundo é o dataset.** Um `<canvas>` atrás do site desenha quadradinhos.
  Numa tela com dados, cada um representa linhas de verdade; nas outras, eles
  formam o logo ou descansam embaixo, sem número nem legenda.
- **A ousadia fica no campo; o resto é quieto.** Textos, tabelas e
  formulários são simples e legíveis por cima dele.
- **Nenhum dado fictício.** Sem dados reais, a tela mostra um estado vazio com
  a próxima ação ("Envie um dataset para começar"), nunca números inventados.
- **Atividade dos agentes vem apenas de eventos reais** do backend. A
  varredura da análise só anda enquanto um passo está rodando.
- O canvas é `aria-hidden`: todo número que ele desenha também existe como
  texto ou tabela.
- Cada tela implementa os estados **loading, empty, success, error e disabled**.
- Evitar: gradiente decorativo, vidro fosco, emoji, rótulo em maiúsculas,
  cartão dentro de cartão e animação de entrada em cada bloco.

## 2. O campo (`src/components/field/`)

| Arquivo | O que faz |
|---|---|
| `engine.ts` | Física e desenho. Sem React. Cada quadradinho é uma mola presa ao seu lugar. |
| `shape.ts` | O vocabulário: `Cell` (posição, lado, cor) e `Shape` (lista de lugares). |
| `data-shapes.ts` | Formas a partir de números: histograma, distribuição, linhas da análise, dispersão, descanso. |
| `logo-shape.ts`, `glyph-shape.ts` | Formas que são só desenho: o "D" e as figuras dos agentes. |
| `scale.ts` | Quantas linhas cada quadradinho vale. |
| `field.tsx` | O lado React: `FieldProvider` (o canvas) e `FieldSlot` (o lugar na tela). |

- Uma tela mostra uma forma pondo `<FieldSlot shape={...}>` no layout. O campo
  mede a caixa e leva os quadradinhos até lá. Sem slot, vale `restShape`.
- **Limite:** 6.000 quadradinhos no computador e 3.000 no celular. A escala
  sobe em passos de 1, 2, 5, 10, 20, 50... e a tela diz quantas linhas cada um
  vale (`useRowsEach`).
- **Movimento:** para 5 s depois da última ação e com a aba escondida. Fica
  parado com "reduzir movimento" no sistema ou com "Movimento do fundo:
  desligado" em Configurações (`useStill`).
- As formas são funções puras, testadas sem tela em `field.test.ts`.

## 3. Design tokens

Definidos em `src/styles/tokens.css` e expostos ao Tailwind 4 em
`globals.css`. Componentes usam só tokens, nunca cores literais; o motor do
campo lê os mesmos.

### Cores (tema escuro padrão / tema claro)

A paleta é a **viridis**, a escala padrão do matplotlib: vai do berinjela
(valor baixo) ao amarelo (valor alto) sempre clareando, e por isso continua
legível para daltônicos e em preto e branco.

| Token | Escuro | Claro | Uso |
|---|---|---|---|
| `--bg` | `#220730` | `#EDF2EC` | Fundo |
| `--surface` | `#351449` | `#FBFDF8` | Painéis, tabelas, menu |
| `--surface-raised` | `#43205A` | `#FFFFFF` | Menus, janelas, item em destaque |
| `--border` | `#573569` | `#C3CEC4` | Divisórias |
| `--border-strong` | `#8F6FA3` | `#857590` | Contorno de campo (≥ 3:1) |
| `--text` | `#F3F6E6` | `#2A0A38` | Texto principal |
| `--text-muted` | `#C0ADCE` | `#65516F` | Metadados, legendas |
| `--primary` | `#FDE725` | `#440154` | Ação principal, links |
| `--success` | `#5FDC9A` | `#12704A` | Concluído |
| `--warning` | `#FFAB5E` | `#94470A` | Aguardando, avisos |
| `--danger` | `#FF8C9C` | `#B3203E` | Erro, ações destrutivas |
| `--field-0…9` | escura → amarela | verde → berinjela | Escala do campo |
| `--chart-1…5` | — | — | Séries dos gráficos |
| `--band-1…5` | iguais nos dois temas | | Faixas dos agentes |

Contraste medido (fórmula WCAG 2.x) das cores de texto e de status sobre
`--bg`, `--bg-subtle`, `--surface` e `--surface-raised`: o menor valor é
**5,4:1** no escuro e **4,9:1** no claro. O texto do botão principal tem
13,9:1 e 12,1:1. O teste `src/styles/tokens.test.ts` impede regressões.

As cinco cores de gráfico se distinguem com protanopia e deuteranopia
simuladas. Mesmo assim, cada série tem nome na legenda e a tabela com os dados
fica abaixo do gráfico.

### Letra, forma e espaço

| Token | Valor |
|---|---|
| Fontes | **Unbounded** nos títulos e números grandes (`type-display`) e **Onest** no texto, servidas pelo próprio site. Ids e código usam a fonte monoespaçada do sistema. |
| Escala | 13 · 14 · 15 (corpo) · 17 · 19 · 23 · 27 · 38 · 52 px |
| Forma | A do "D": lado esquerdo reto, direito redondo. Botões e campos usam `rounded-d`, com `--d` igual a meia altura; painéis usam `rounded-xl` (4 e 28 px). |
| Barras | Recortadas em quadradinhos com `cell-row` |
| Números | `tabular` em tabelas e métricas |
| Sombras | Só em elementos flutuantes (`--shadow-popover`) |

## 4. Layout

```
┌────────────────────────────────────────────────────────────┐
│ Logo                              EN|PT · tema · conta      │
│                                                            │
│ PageHeader: título · descrição · ações                     │
│                                                            │
│ Conteúdo (até 1.320 px)            ← o campo, atrás de tudo │
│                                                            │
│        ▂▃▆▃▂ ▁ ▁ ▁ ▁ ▁ ▁ ▁ ▁ ▁ ▁                          │
│      [ Visão geral · Projetos · ... · Relatórios )          │
└────────────────────────────────────────────────────────────┘
```

- **Menu embaixo** (`BottomNav`), com 7 seções: visão geral, projetos,
  datasets, análises, agentes de IA, modelos e relatórios. Um histograma sobe
  na seção atual e sob o ponteiro. É `<nav aria-label="Main">` com
  `aria-current`.
- No celular ele ocupa a largura toda e rola para o lado, com a seção atual
  no meio.
- Configurações fica no menu da conta.
- `main` reserva espaço embaixo, e `scroll-padding` impede que o item em foco
  fique atrás do cabeçalho ou do menu.
- Abaixo de `lg`, o espaço de trabalho mostra os painéis em abas.

### Abertura

Ao entrar ou abrir o site, os quadradinhos montam o "D", a linha do gráfico é
traçada e fileiras saem pela direita. Fica pelo menos 1,8 s; um clique ou uma
tecla pula. Não há porcentagem, porque o navegador não sabe quanto falta. A
página já está montada por baixo, buscando os dados. Trocar de tela não passa
pela abertura.

## 5. Mapa de telas e rotas

| Rota | Tela | Fase |
|---|---|---|
| `/login`, `/register`, `/forgot-password`, `/reset-password` | Autenticação | 1 |
| `/` | Overview | 2 |
| `/projects`, `/projects/[id]` | Projetos | 2 |
| `/datasets`, `/datasets/[id]` | Dataset Explorer (preview, schema, perfil, qualidade) | 2 |
| `/projects/[id]/workspace` | AI Analysis Workspace (chat, contexto, execução) | 5 |
| `/analyses`, `/analyses/[id]` | Lista com filtros e comparação lado a lado; resultados em abas | 5–6 |
| `/agents` | Agent Monitoring | 5 |
| `/models`, `/models/[id]` | Modelos e previsões | 6 |
| `/reports`, `/reports/[id]` | Relatórios e exportação | 6 |
| `/settings` | Perfil, idioma, movimento do fundo, senha e sessões numa página só (sem abas) | 1–2 |

O antigo `/history` foi fundido em `/analyses` (as duas telas mostravam a
mesma lista) e redireciona para lá.

O que o campo mostra em cada tela:

| Tela | Forma |
|---|---|
| Entrada e abertura | O "D" do logo |
| Visão geral | Histograma de uma coluna do dataset pronto mais recente |
| Dataset | Distribuição da coluna escolhida, com quartis e células vazias |
| Análise rodando | Linhas do dataset e, ao lado, as incomuns já encontradas |
| Resultado de modelo | Previsto e real das linhas de teste |
| Agentes | Uma figura por especialista, em cinco faixas de cor |
| Demais | Descanso: soltos no fundo e dois montes nos cantos de baixo |

## 6. Componentes

Construídos na Fase 1 (base) e conforme cada tela exige:

- **Base (`components/ui`, estilo shadcn):** Button, Input, Select, Textarea,
  Dialog, DropdownMenu, Tooltip, Tabs, Table, Badge, Skeleton, Spinner,
  Toaster, FormField, Segmented (ligado/desligado, idioma), StatList,
  ShowMore. Escritos à mão sobre Radix; Select usa o `<select>` nativo.
- **Layout:** AppShell, AppHeader (com LanguageSwitcher e ThemeToggle),
  BottomNav, PageHeader, SectionHeading.
- **Estados:** EmptyState, ErrorState, LoadingState, ConfirmationDialog.
- **Campo:** FieldProvider, FieldSlot, DatasetHero (visão geral), RowsField
  (análise), WorkspaceLoading (abertura).
- **Achado:** `finding.ts` e `headline.ts` montam a frase do resultado com os
  fatos do servidor, procurados pelo rótulo nos dois idiomas. Se o rótulo não
  existir, não aparece frase nenhuma.
- **Dados:** DatasetList, PreviewTable, ColumnProfiles, VersionsPanel,
  CleaningEditor, CellBars, ChartView (Plotly sob demanda e tabela).
- **Análises e agentes:** StartAnalysis, RunProgress, ModelOutcome,
  AnomalyOutcome, AnalysisPlan (grafo de dependências), ExecutionTimeline,
  ToolResultView, AgentsView.
- **Conversa:** Composer, AnalysisReply, ContextPane, ExecutionPane.
- **Saídas:** ReportViewer, ModelView, ModelComparison, PredictionForm,
  BatchPrediction.

## 7. Idiomas (ADR-0022)

- Toda a interface existe em inglês e em português. O texto em inglês é a
  chave (`t("Cancel")`) e `src/i18n/pt.ts` traz a tradução; o tipo
  `MessageKey` faz o `typecheck` falhar se faltar uma frase.
- O idioma vem do cookie `dm-locale` ou, na primeira visita, do
  `Accept-Language`. O seletor **EN | PT** (`LanguageSwitcher`) fica no
  cabeçalho, nas telas de entrada e em Configurações.
- Datas, números e tamanhos usam `fmt` de `useI18n()` (Intl em `pt-BR` ou
  `en`). O `<html lang>` acompanha a escolha.
- Textos escritos pelo backend (resultados, erros, PDF) chegam traduzidos
  pela API; ao trocar o idioma, as consultas são refeitas.
- O Plotly só traz inglês: `features/analyses/chart-locale.ts` ensina a ele os
  meses, a ordem das datas e as palavras do balão das caixas.
- Detalhes e exemplos: `docs/aprendizado/idiomas.md`.

## 8. Acessibilidade

- Navegação completa por teclado; foco visível com anel `--focus-ring`.
- Componentes Radix para semântica ARIA correta.
- Status nunca transmitido só por cor: ícone + texto.
- Gráficos com título, descrição e tabela de dados alternativa.
- Movimento: para sozinho, respeita o sistema e pode ser desligado
  (WCAG 2.2.2).
- Teste automatizado com `@axe-core/playwright` nas telas principais. Os testes
  de ponta a ponta rodam com "reduzir movimento"; `e2e/opening.spec.ts` cobre a
  abertura animada.
