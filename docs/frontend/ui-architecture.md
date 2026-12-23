# Frontend — arquitetura de interface e design system

> Decisão base: [ADR-0012](../decisions/0012-frontend-architecture.md).

## 1. Princípios de produto

- Ferramenta de trabalho, não vitrine: densidade útil, hierarquia clara,
  navegação previsível. A **única vitrine** são as telas de entrada (login,
  cadastro, senha): lá um título grande e o desenho do fluxo dos agentes
  explicam o produto a quem chega. Dentro do app, as telas continuam sóbrias.
- Identidade: fundo azul-meia-noite e destaque azul-lavanda, a cor do "Mind"
  no logo. O logo é um "D" cujo lado esquerdo se desfaz em quadradinhos (os
  dados) com uma linha de gráfico subindo por dentro. Na visão geral, o mesmo
  "D" aparece grande, como marca d'água, com um arco de luz.
- Contadores em cartões com ícone colorido; títulos de seção com ícone; menu
  lateral com o item ativo em pílula preenchida.
- **Nenhum dado fictício.** Sem dados reais, o componente mostra um estado
  vazio com a próxima ação ("Envie um dataset para começar"), nunca números
  inventados.
- **Atividade dos agentes vem apenas de eventos reais** do backend; não há
  animação de "pensando". O desenho animado das telas de entrada mostra a
  arquitetura (como uma análise percorre os agentes), não uma análise de
  verdade, e roda uma vez só.
- Cada tela implementa os estados **loading, empty, success, error e disabled**.
- Proibido: gradientes chamativos, fundos roxos genéricos, glassmorphism,
  emojis; títulos gigantes e textos de marketing fora das
  telas de entrada.

## 2. Design tokens

Definidos como variáveis CSS em `src/styles/tokens.css` e expostos ao Tailwind 4
via `@theme`. Os componentes usam apenas tokens, nunca cores literais.

### Cores (tema escuro padrão / tema claro)

| Token | Escuro | Claro | Uso |
|---|---|---|---|
| `--bg` | `#0B0F1E` | `#F5F6FB` | Fundo da aplicação |
| `--bg-subtle` | `#0F1427` | `#ECEEF7` | Sidebar, áreas secundárias |
| `--surface` | `#141A31` | `#FFFFFF` | Painéis, tabelas |
| `--surface-raised` | `#1A2140` | `#FFFFFF` + sombra | Menus, popovers, diálogos, item ativo |
| `--border` | `#252D4D` | `#DDE0EE` | Divisórias e contornos |
| `--text` | `#EEF0FA` | `#121731` | Texto principal |
| `--text-muted` | `#A5ACCE` | `#4F5677` | Metadados, legendas |
| `--primary` | `#7C8CFF` | `#3550D6` | Ação principal, foco, links, item ativo |
| `--success` | `#4FD1A5` | `#11744F` | Concluído |
| `--warning` | `#FF9466` | `#A8441A` | Aguardando, avisos |
| `--danger` | `#FF6B85` | `#C0283F` | Erro, ações destrutivas |
| `--grid-line` | `#1D2442` | `#E1E4F0` | Papel milimetrado das telas de entrada e dos estados vazios |

Contraste medido (fórmula WCAG 2.x) para texto sobre `--bg`, `--bg-subtle` e
`--surface`: todas as cores de texto e de status ficam **≥ 4,5:1 (AA)** nos dois
temas; o teste `src/styles/tokens.test.ts` impede regressões. No tema escuro,
sobre `--surface-raised` (item ativo do menu, menus), as cores de texto e de
status ficam entre 5,3:1 e 13,8:1. O texto dos botões principais tem 9,9:1
(escuro) e 6,2:1 (claro).
A paleta de gráficos é separada (`--chart-1…5`); o teste confere que cada
série tem pelo menos 3:1 contra `--surface`. Ela não foi validada por um
simulador de daltonismo, então os gráficos não dependem só da cor: cada série
tem nome na legenda e a tabela com os dados fica abaixo do gráfico.

### Tipografia, espaço e forma

| Token | Valor |
|---|---|
| Fonte | **Geist Sans** (interface), **Bricolage Grotesque** (títulos e números de medida, classe `type-display`, servida pelo próprio site) e **Geist Mono** (ids, código) |
| Escala | 12 · 13 · 14 (corpo) · 16 · 20 · 24 · 30 · 44 · 60 px |
| Números | `font-variant-numeric: tabular-nums` em tabelas e métricas |
| Espaçamento | Base 4 px: 4, 8, 12, 16, 24, 32, 48 |
| Raios | 6 px (inputs, botões), 12 px (painéis, tabelas, diálogos), selos em pílula |
| Sombras | Apenas em elementos flutuantes (`--shadow-popover`) |
| Breakpoints | `sm 640` · `md 768` · `lg 1024` · `xl 1280` · `2xl 1536` |
| Movimento | 120–180 ms, só para feedback (hover, abrir menu); a única animação sem ação da pessoa é o fluxo das telas de entrada, uma vez; tudo respeita `prefers-reduced-motion` |

## 3. Layout

```
┌───────────┬──────────────────────────────────────────────────────┐
│ Sidebar   │ Header: breadcrumbs · seletor de projeto · notif. · perfil │
│ (240px,   ├──────────────────────────────────────────────────────┤
│ recolhe   │ PageHeader: título · descrição curta · ações          │
│ para 56px)│                                                      │
│           │ Conteúdo (max-width 1440px, padding 24px)            │
└───────────┴──────────────────────────────────────────────────────┘
```

- Sidebar: Overview, Projects, Datasets, Analyses, AI Agents, Models, Reports,
  History, Settings (ícones Lucide). Estado recolhido persistido.
- Abaixo de `lg`, a sidebar vira *drawer* e o workspace de análise empilha os
  painéis em abas.

## 4. Mapa de telas e rotas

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
| `/settings` | Perfil, idioma, senha e sessões numa página só (sem abas) | 1–2 |

O antigo `/history` foi fundido em `/analyses` (as duas telas mostravam a
mesma lista) e redireciona para lá. Projetos aparecem em cartões; cada agente
tem um ícone próprio e uma barra na taxa de sucesso.

## 5. Componentes

Construídos na Fase 1 (base) e conforme cada tela exige:

- **Base (estilo shadcn):** Button, Input, Select, Textarea, Checkbox, Dialog,
  DropdownMenu, Tooltip, Tabs, Table, Badge, Skeleton, Toast. Escritos à mão
  sobre Radix no padrão do shadcn (o registro do shadcn não era acessível no
  ambiente de build); ficam em `src/components/ui`. Select usa o `<select>`
  nativo.
- **Layout:** AppSidebar, AppHeader (com LanguageSwitcher e ThemeToggle),
  PageHeader, SectionHeading (título de seção com ícone, usado em todas as
  telas), ProjectSwitcher.
- **Estados:** EmptyState, ErrorState, LoadingState, ConfirmationDialog.
- **Dados:** MetricCard, DatasetTable, DataPreview (virtualizada, paginada no
  servidor), SchemaTable, ChartContainer (Plotly lazy + tabela alternativa).
- **Agentes:** AgentCard, AgentStatus, AgentExecutionTimeline, AnalysisPlan
  (grafo de dependências), ResultPanel.
- **Conversa:** AnalysisChat, MessageBubble (mensagens podem conter tabelas e
  gráficos referenciando resultados).
- **Saídas:** ReportViewer, ModelCard.

## 6. Idiomas (ADR-0022)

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
- Detalhes e exemplos: `docs/aprendizado/idiomas.md`.

## 7. Acessibilidade

- Navegação completa por teclado; foco visível com anel `--primary`.
- Componentes Radix para semântica ARIA correta.
- Status nunca transmitido só por cor: ícone + texto.
- Gráficos com título, descrição e tabela de dados alternativa.
- Teste automatizado com `@axe-core/playwright` nas telas principais.
