/**
 * Converte a especificação de gráfico do backend em dados do Plotly e numa
 * tabela com os mesmos números.
 *
 * São funções puras (sem tela), fáceis de testar. Os números chegam prontos:
 * aqui só mudamos o formato, nunca recalculamos.
 */
import type { Data, Layout } from "plotly.js";

import type { I18n } from "@/i18n";
import { ENGLISH } from "@/i18n";

import type { Chart, ResultValue } from "./api";

export const BOX_POINTS = [
  "Minimum",
  "25th percentile",
  "Median",
  "75th percentile",
  "Maximum",
] as const;
export const TABLE_ROW_LIMIT = 200;

/** Cores lidas do tema (tokens.css). */
export interface ChartTheme {
  series: string[];
  text: string;
  muted: string;
  grid: string;
  surface: string;
  negative: string;
}

type Datum = string | number | null;

/**
 * O Plotly entende algumas tags HTML dentro de textos (<b>, <a href>...).
 * Nomes de colunas e valores vêm do dataset, que não é confiável: trocamos
 * < > & pelas entidades, que o Plotly mostra como o próprio caractere. Assim
 * um valor como "<a href=...>" aparece escrito, sem virar um link.
 */
export function plain(text: string): string {
  return text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
}

function toDatum(value: ResultValue, t: I18n["t"]): Datum {
  if (typeof value === "boolean") return value ? t("Yes") : t("No");
  if (typeof value === "string") return plain(value);
  return value;
}

/** Uma correlação: todos os números entre -1 e 1. Usa escala que diverge do zero. */
function isCorrelation(chart: Chart): boolean {
  return chart.series.every((s) =>
    (s.y ?? []).every((v) => v === null || (typeof v === "number" && v >= -1 && v <= 1)),
  );
}

export function toTraces(chart: Chart, theme: ChartTheme, t: I18n["t"] = ENGLISH.t): Data[] {
  const datum = (value: ResultValue) => toDatum(value, t);
  const color = (i: number) => theme.series[i % theme.series.length]!;
  const series = chart.series;

  switch (chart.kind) {
    case "histogram":
    case "bar":
      return series.map((s, i) => ({
        type: "bar",
        name: plain(s.name),
        x: (s.x ?? []).map(datum),
        y: (s.y ?? []).map(datum),
        marker: { color: color(i) },
      }));
    case "line":
      return series.map((s, i) => ({
        type: "scatter",
        mode: "lines+markers",
        name: plain(s.name),
        x: (s.x ?? []).map(datum),
        y: (s.y ?? []).map(datum),
        line: { color: color(i), width: 2 },
        marker: { size: 5 },
      }));
    case "scatter":
      return series.map((s, i) => ({
        type: "scatter",
        mode: "markers",
        name: plain(s.name),
        x: (s.x ?? []).map(datum),
        y: (s.y ?? []).map(datum),
        marker: { color: color(i), size: 6, opacity: 0.7 },
      }));
    case "box":
      // Caixas já calculadas: o Plotly só desenha os cinco números.
      return series.map((s, i) => {
        const [min, q1, median, q3, max] = (s.y ?? []).map(datum);
        return {
          type: "box",
          name: plain(s.name),
          x: [plain(s.name)],
          lowerfence: [min],
          q1: [q1],
          median: [median],
          q3: [q3],
          upperfence: [max],
          marker: { color: color(i) },
        } as Data;
      });
    case "heatmap": {
      const correlation = isCorrelation(chart);
      const columns = (series[0]?.x ?? []).map(datum);
      return [
        {
          type: "heatmap",
          x: columns,
          y: series.map((s) => plain(s.name)),
          z: series.map((s) => (s.y ?? []).map(datum)),
          colorscale: correlation
            ? [
                [0, theme.negative],
                [0.5, theme.surface],
                [1, theme.series[0]!],
              ]
            : [
                [0, theme.surface],
                [1, theme.series[0]!],
              ],
          ...(correlation ? { zmin: -1, zmax: 1 } : {}),
          // Com poucas células, o número aparece dentro de cada uma.
          ...(series.length <= 10 && columns.length <= 10 ? { texttemplate: "%{z:.2f}" } : {}),
          hoverongaps: false,
        } as Data,
      ];
    }
  }
}

/**
 * `separators` diz ao Plotly qual é a vírgula decimal e o separador de milhar
 * dos eixos: ".," em inglês (1,234.5) e ",." em português (1.234,5).
 */
export function toLayout(
  chart: Chart,
  theme: ChartTheme,
  separators: string = ".,",
): Partial<Layout> {
  const axis = (title: string) => ({
    title: { text: plain(title) },
    color: theme.muted,
    gridcolor: theme.grid,
    zerolinecolor: theme.grid,
    automargin: true,
  });
  return {
    separators,
    height: chart.kind === "heatmap" ? Math.max(280, 60 + chart.series.length * 36) : 300,
    margin: { t: 12, r: 12, b: 12, l: 12 },
    paper_bgcolor: "rgba(0,0,0,0)",
    plot_bgcolor: "rgba(0,0,0,0)",
    font: { family: "inherit", color: theme.text, size: 12 },
    bargap: chart.kind === "histogram" ? 0.02 : 0.25,
    showlegend: chart.kind !== "box" && chart.kind !== "heatmap" && chart.series.length > 1,
    legend: { orientation: "h", y: -0.2 },
    xaxis: axis(chart.x_label ?? ""),
    yaxis: {
      ...axis(chart.y_label ?? ""),
      ...(chart.kind === "heatmap" ? { autorange: "reversed" as const } : {}),
    },
  };
}

/**
 * A mesma informação do gráfico como tabela (para leitores de tela e para conferir).
 * Só os cabeçalhos que nós escrevemos passam por `t`; nomes de colunas e
 * valores do dataset ficam como estão.
 */
export function chartTable(
  chart: Chart,
  t: I18n["t"] = ENGLISH.t,
): {
  columns: string[];
  rows: ResultValue[][];
  total: number;
} {
  const series = chart.series;
  const x = chart.x_label || "x";
  const y = chart.y_label || "y";
  let columns: string[];
  let rows: ResultValue[][];

  if (chart.kind === "box") {
    columns = [t("Group"), ...BOX_POINTS.map((point) => t(point))];
    rows = series.map((s) => [s.name, ...(s.y ?? [])]);
  } else if (chart.kind === "heatmap") {
    columns = ["", ...(series[0]?.x ?? []).map(String)];
    rows = series.map((s) => [s.name, ...(s.y ?? [])]);
  } else {
    const xName = chart.kind === "histogram" ? t("{name} (bin center)", { name: x }) : x;
    const grouped = series.length > 1;
    columns = grouped ? [t("Series"), xName, y] : [xName, y];
    rows = series.flatMap((s) =>
      (s.x ?? []).map((value, i) => {
        const point = [value, s.y?.[i] ?? null];
        return grouped ? [s.name, ...point] : point;
      }),
    );
  }
  return { columns, rows: rows.slice(0, TABLE_ROW_LIMIT), total: rows.length };
}
