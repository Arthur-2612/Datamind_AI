# Frontend — arquitetura de interface e design system

> Decisão base: [ADR-0012](../decisions/0012-frontend-architecture.md).

## 1. Princípios de produto

- Ferramenta de trabalho, não vitrine: densidade útil, hierarquia clara,
  navegação previsível.
- **Nenhum dado fictício.** Sem dados reais, o componente mostra um estado
  vazio com a próxima ação ("Envie um dataset para começar"), nunca números
  inventados.
- **Atividade dos agentes vem apenas de eventos reais** do backend; não há
  animação de "pensando".
- Cada tela implementa os estados **loading, empty, success, error e disabled**.
- Proibido: gradientes chamativos, fundos roxos genéricos, glassmorphism,
  emojis, ícones decorativos, títulos gigantes, textos de marketing.

## 2. Design tokens

Definidos como variáveis CSS em `src/styles/tokens.css` e expostos ao Tailwind 4
via `@theme`. Os componentes usam apenas tokens, nunca cores literais.

### Cores (tema escuro padrão / tema claro)

| Token | Escuro | Claro | Uso |
|---|---|---|---|
| `--bg` | `#0B0D10` | `#FFFFFF` | Fundo da aplicação |
| `--bg-subtle` | `#11151B` | `#F7F8FA` | Sidebar, áreas secundárias |
| `--surface` | `#171C24` | `#FFFFFF` | Painéis, tabelas |
| `--surface-raised` | `#1D2430` | `#FFFFFF` + sombra | Menus, popovers, diálogos |
| `--border` | `#29313D` | `#E3E6EB` | Divisórias e contornos |
| `--text` | `#F1F3F5` | `#0F1419` | Texto principal |
| `--text-muted` | `#9AA4B2` | `#5B6573` | Metadados, legendas |
| `--primary` | `#4F8CFF` | `#2563D9` | Ação principal, foco, links |
| `--success` | `#36B37E` | `#18794E` | Concluído |
| `--warning` | `#E5A93D` | `#8F5B00` | Aguardando, avisos |
| `--danger` | `#E05B65` | `#C42F3C` | Erro, ações destrutivas |

Contraste medido (fórmula WCAG 2.x) para texto sobre `--bg`, `--bg-subtle` e
`--surface`: todas as cores de texto e de status ficam **≥ 4,5:1 (AA)** nos dois
temas. Exceção: no tema escuro, cores de status sobre `--surface-raised` ficam
entre 4,3 e 4,9:1; ali elas são usadas só em ícones e badges com texto em
`--text`. Na Fase 1 um teste automatizado dos tokens impede regressões.
A paleta de gráficos é separada (`--chart-1…8`) e validada para daltonismo.

### Tipografia, espaço e forma

| Token | Valor |
|---|---|
| Fonte | **Geist Sans** (interface) e **Geist Mono** (números, ids, código), via `next/font` |
| Escala | 12 · 13 · 14 (corpo) · 16 · 20 · 24 px |
| Números | `font-variant-numeric: tabular-nums` em tabelas e métricas |
| Espaçamento | Base 4 px: 4, 8, 12, 16, 24, 32, 48 |
| Raios | 4 px (inputs, badges), 6 px (botões, painéis), 8 px (diálogos) |
| Sombras | Apenas em elementos flutuantes (`--shadow-popover`) |
| Breakpoints | `sm 640` · `md 768` · `lg 1024` · `xl 1280` · `2xl 1536` |
| Movimento | 120–180 ms, só para feedback (hover, abrir menu); respeita `prefers-reduced-motion` |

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
| `/analyses`, `/analyses/[id]` | Resultados em abas | 5 |
| `/agents` | Agent Monitoring | 5 |
| `/models`, `/models/[id]` | Modelos e previsões | 6 |
| `/reports`, `/reports/[id]` | Relatórios e exportação | 6 |
| `/history` | Histórico e comparação de análises | 5–6 |
| `/settings/*` | Perfil, preferências, tema, sessões | 1–2 |

## 5. Componentes

Construídos na Fase 1 (base) e conforme cada tela exige:

- **Base (estilo shadcn):** Button, Input, Select, Textarea, Checkbox, Dialog,
  DropdownMenu, Tooltip, Tabs, Table, Badge, Skeleton, Toast. Escritos à mão
  sobre Radix no padrão do shadcn (o registro do shadcn não era acessível no
  ambiente de build); ficam em `src/components/ui`. Select usa o `<select>`
  nativo.
- **Layout:** AppSidebar, AppHeader, PageHeader, ProjectSwitcher.
- **Estados:** EmptyState, ErrorState, LoadingState, ConfirmationDialog.
- **Dados:** MetricCard, DatasetTable, DataPreview (virtualizada, paginada no
  servidor), SchemaTable, ChartContainer (Plotly lazy + tabela alternativa).
- **Agentes:** AgentCard, AgentStatus, AgentExecutionTimeline, AnalysisPlan
  (grafo de dependências), ResultPanel.
- **Conversa:** AnalysisChat, MessageBubble (mensagens podem conter tabelas e
  gráficos referenciando resultados).
- **Saídas:** ReportViewer, ModelCard.

## 6. Acessibilidade

- Navegação completa por teclado; foco visível com anel `--primary`.
- Componentes Radix para semântica ARIA correta.
- Status nunca transmitido só por cor: ícone + texto.
- Gráficos com título, descrição e tabela de dados alternativa.
- Teste automatizado com `@axe-core/playwright` nas telas principais.
