# ADR-0013 — Relatórios fundamentados e exportação

- **Status:** Aceita
- **Data:** 2026-12-19

## Contexto
O Report Agent não pode apresentar métricas que não existam nos resultados dos
especialistas. O relatório precisa ser exportável em PDF e CSV.

## Decisão
- O relatório é um **documento estruturado** (`ReportContent`, Pydantic) com as
  12 seções da especificação. Cada seção referencia `analysis_results` por id.
- Seções numéricas (qualidade, estatísticas, métricas de ML) são montadas
  **deterministicamente** a partir dos resultados. O LLM escreve apenas resumo
  executivo, descobertas e recomendações.
- **Verificação de fundamentação:** todo número presente no texto do LLM é
  extraído e conferido contra os valores dos resultados (com tolerância de
  arredondamento). Números não encontrados fazem o texto ser rejeitado e
  regenerado uma vez; se persistir, o texto é descartado e a seção mostra
  apenas os dados.
- Exportação: PDF por **Jinja2 → HTML → WeasyPrint**; CSV para tabelas de
  resultados e previsões.

## Consequências
- Relatórios auditáveis e sem números inventados.
- WeasyPrint exige bibliotecas de sistema (Pango) na imagem do worker.
