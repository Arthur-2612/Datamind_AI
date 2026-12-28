import { render, screen, waitFor } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import { LocaleProvider } from "@/i18n";

import type { Chart } from "./api";
import { chartTable, TABLE_ROW_LIMIT, toLayout, toTraces, type ChartTheme } from "./chart-spec";
import { ChartView } from "./chart-view";

// No jsdom não há canvas/SVG de verdade: o Plotly é trocado por um dublê.
const react = vi.fn().mockResolvedValue(undefined);
vi.mock("plotly.js-cartesian-dist-min", () => ({ default: { react, purge: vi.fn() } }));

const theme: ChartTheme = {
  series: ["#111111", "#222222"],
  text: "#ffffff",
  muted: "#999999",
  grid: "#333333",
  surface: "#000000",
  negative: "#ff0000",
};

const bars: Chart = {
  kind: "bar",
  title: "Most common values of cor",
  x_label: "cor",
  y_label: "Rows",
  series: [{ name: "Rows", x: ["azul", "verde"], y: [3, 1] }],
};

describe("toTraces", () => {
  it("keeps the numbers of a bar chart", () => {
    const [trace] = toTraces(bars, theme) as Array<Record<string, unknown>>;
    expect(trace).toMatchObject({ type: "bar", x: ["azul", "verde"], y: [3, 1] });
  });

  it("shows tags from the dataset as text, not as Plotly markup", () => {
    const hostile: Chart = {
      ...bars,
      x_label: "<b>cor</b>",
      series: [
        { name: "<a href='https://evil.example'>Rows</a>", x: ["a & b", "<i>x</i>"], y: [3, 1] },
      ],
    };
    const [trace] = toTraces(hostile, theme) as Array<Record<string, unknown>>;
    expect(trace).toMatchObject({
      name: "&lt;a href='https://evil.example'&gt;Rows&lt;/a&gt;",
      x: ["a &amp; b", "&lt;i&gt;x&lt;/i&gt;"],
    });
    expect(toLayout(hostile, theme).xaxis?.title).toEqual({ text: "&lt;b&gt;cor&lt;/b&gt;" });
    // A tabela acessível mostra o texto original.
    expect(chartTable(hostile).rows[1]).toEqual(["<i>x</i>", 1]);
  });

  it("draws precomputed boxes", () => {
    const box: Chart = {
      kind: "box",
      title: "b",
      x_label: "",
      y_label: "",
      series: [{ name: "a", x: [], y: [1, 2, 3, 4, 5] }],
    };
    expect(toTraces(box, theme)[0]).toMatchObject({
      type: "box",
      lowerfence: [1],
      q1: [2],
      median: [3],
      q3: [4],
      upperfence: [5],
    });
  });

  it("uses a scale centered on zero for correlations", () => {
    const heat: Chart = {
      kind: "heatmap",
      title: "h",
      x_label: "",
      y_label: "",
      series: [
        { name: "x", x: ["x", "y"], y: [1, -0.5] },
        { name: "y", x: ["x", "y"], y: [-0.5, 1] },
      ],
    };
    const [trace] = toTraces(heat, theme) as Array<Record<string, unknown>>;
    expect(trace).toMatchObject({
      zmin: -1,
      zmax: 1,
      z: [
        [1, -0.5],
        [-0.5, 1],
      ],
    });
    expect(toLayout(heat, theme).showlegend).toBe(false);
  });
});

describe("chartTable", () => {
  it("lists the points of each series", () => {
    const scatter: Chart = {
      kind: "scatter",
      title: "s",
      x_label: "a",
      y_label: "b",
      series: [
        { name: "Group 1", x: [1], y: [2] },
        { name: "Group 2", x: [3], y: [4] },
      ],
    };
    expect(chartTable(scatter)).toEqual({
      columns: ["Series", "a", "b"],
      rows: [
        ["Group 1", 1, 2],
        ["Group 2", 3, 4],
      ],
      total: 2,
    });
  });

  it("limits long tables", () => {
    const many = Array.from({ length: 500 }, (_, i) => i);
    const line: Chart = {
      kind: "line",
      title: "l",
      x_label: "",
      y_label: "",
      series: [{ name: "v", x: many, y: many }],
    };
    const table = chartTable(line);
    expect(table.rows).toHaveLength(TABLE_ROW_LIMIT);
    expect(table.total).toBe(500);
  });
});

describe("ChartView", () => {
  it("draws with Plotly and offers the same data as a table", async () => {
    render(<ChartView chart={bars} />);
    expect(screen.getByLabelText("Loading chart")).toBeInTheDocument();
    await waitFor(() => expect(react).toHaveBeenCalled());
    await waitFor(() => expect(screen.queryByLabelText("Loading chart")).toBeNull());
    expect(screen.getByText("Chart data as a table")).toBeInTheDocument();
    expect(screen.getByRole("cell", { name: "azul" })).toBeInTheDocument();
  });

  it("tells Plotly to write the dates in Portuguese", async () => {
    react.mockClear();
    render(
      <LocaleProvider initialLocale="pt">
        <ChartView chart={bars} />
      </LocaleProvider>,
    );
    await waitFor(() => expect(react).toHaveBeenCalled());
    const config = react.mock.calls[0]![3];
    expect(config.locale).toBe("pt-BR");
    const { format } = config.locales["pt-BR"];
    expect(format.shortMonths[1]).toBe("fev");
    // Um nome a mais ou a menos deslocaria todos os meses do gráfico.
    expect([format.months, format.shortMonths].map((names) => names.length)).toEqual([12, 12]);
    expect([format.days, format.shortDays].map((names) => names.length)).toEqual([7, 7]);
  });

  it("shows the table when the chart cannot be drawn", async () => {
    react.mockRejectedValueOnce(new Error("no canvas"));
    render(<ChartView chart={bars} />);
    expect(await screen.findByRole("alert")).toHaveTextContent("could not be drawn");
  });
});
