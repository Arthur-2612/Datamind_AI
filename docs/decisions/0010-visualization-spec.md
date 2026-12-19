# ADR-0010 — Visualizações: especificação Plotly validada no backend

- **Status:** Aceita
- **Data:** 2026-12-19

## Contexto
A especificação pede Plotly para o Visualization Agent e Recharts ou Plotly no
frontend. Gráficos devem vir de resultados reais e ser renderizáveis pelo
frontend com dados estruturados.

## Decisão
- As ferramentas de visualização montam figuras com **Plotly (Python)** a partir
  de dados calculados por outras ferramentas (nunca pelo LLM) e salvam o
  **JSON da figura** em `visualizations.data`, além de `chart_type` e metadados.
- O backend **remove do JSON** estilos e cores; o tema é aplicado pelo
  frontend, garantindo consistência visual e modo claro/escuro.
- O frontend renderiza com `plotly.js-cartesian-dist-min` carregado sob demanda
  (*lazy*), encapsulado em um `ChartContainer` com título, legenda acessível,
  tabela alternativa de dados e estados de loading/erro.
- **Recharts** é usado apenas em indicadores leves da aplicação (ex.: atividade
  no Overview), onde o Plotly seria pesado.
- Amostragem no backend para gráficos com muitos pontos (limite configurável),
  informada na legenda.

## Alternativas consideradas
- **Spec própria de gráfico:** mais controle, mas reinventaria o Plotly.
- **Imagens PNG:** perdem interatividade e acessibilidade.

## Consequências
- O mesmo JSON serve à interface e ao relatório PDF (via exportação estática).
- O bundle do Plotly só é baixado em telas com gráficos.
