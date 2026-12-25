import { readFileSync } from "node:fs";
import { join } from "node:path";

import { render, screen, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { ENGLISH } from "@/i18n";

import type { AnalysisTask, ResultValue } from "./api";
import { headline } from "./headline";
import { ModelOutcome } from "./model-outcome";
import { COLUMN, modelResult } from "./model-result";
import { plotScale } from "./plot-scale";
import { RunProgress } from "./run-progress";

function task(overrides: Partial<AnalysisTask>): AnalysisTask {
  return {
    id: crypto.randomUUID(),
    key: "t",
    position: 0,
    title: "Step",
    agent: "data_engineer",
    tool: "missing_values",
    params: {},
    depends_on: [],
    status: "completed",
    result: null,
    interpretation: null,
    error_message: null,
    started_at: null,
    finished_at: null,
    ...overrides,
  };
}

const facts = (values: Record<string, ResultValue>) =>
  Object.entries(values).map(([label, value]) => ({ label, value }));

const trained = task({
  tool: "train_models",
  agent: "ml_engineer",
  result: {
    facts: facts({
      Target: "price",
      "Training rows": 80,
      "Test rows": 20,
      "Recommended model": "Linear regression",
      "Test R²": 0.9,
    }),
    tables: [
      {
        title: "Model comparison",
        columns: ["Model", "CV RMSE", "CV RMSE std", "Test RMSE", "Test MAE"],
        rows: [
          ["Baseline (mean)", 12, 1, 12.5, 8],
          ["Linear regression", 3.5, 0.9, 3.7, 1.94],
          ["Random forest", 3.9, 1.1, 4, 2.1],
        ],
      },
    ],
    charts: [
      {
        kind: "bar",
        title: "Most important columns",
        x_label: "Column",
        y_label: "Importance",
        series: [{ name: "Importance", x: ["revenue", "store"], y: [15.6, 0.1] }],
      },
      {
        kind: "scatter",
        title: "Predicted vs actual",
        x_label: "Actual",
        y_label: "Predicted",
        series: [{ name: "Predicted", x: [1, 2, null], y: [1.5, 2.5, 3] }],
      },
    ],
    notes: [],
  },
});

const ml = { analysis_type: "machine_learning" as const, tasks: [trained] };

describe("modelResult", () => {
  it("reads the scores, the errors and the predictions as the server sent them", () => {
    expect(modelResult(ml)).toEqual({
      target: "price",
      recommended: "Linear regression",
      metric: "CV RMSE",
      lowerIsBetter: true,
      models: [
        { name: "Linear regression", score: 3.5 },
        { name: "Random forest", score: 3.9 },
        { name: "Baseline (mean)", score: 12 },
      ],
      averageError: 1.94,
      importance: [
        { column: "revenue", value: 15.6 },
        { column: "store", value: 0.1 },
      ],
      points: [
        { actual: 1, predicted: 1.5 },
        { actual: 2, predicted: 2.5 },
      ],
      trainingRows: 80,
      testRows: 20,
    });
  });

  it("gives up when the table is not there", () => {
    expect(modelResult({ tasks: [task({ tool: "train_models" })] })).toBeNull();
    expect(modelResult({ tasks: [] })).toBeNull();
  });

  it("looks for column names that exist in the backend catalog", () => {
    const catalog = readFileSync(join(process.cwd(), "../backend/app/i18n.py"), "utf8");
    for (const [english, portuguese] of Object.values(COLUMN)) {
      expect(catalog).toContain(`"${english}": "${portuguese}"`);
    }
  });
});

describe("headline", () => {
  it("says which model won and how much it misses", () => {
    expect(headline(ml, ENGLISH)).toBe(
      "Linear regression predicts price and is off by 1.94 on average",
    );
  });

  it("does not call a rounding residue an error", () => {
    const [comparison] = trained.result!.tables!;
    const rows = [["Linear regression", 3.5e-15, 0, 3.7e-15, 1.78e-15]];
    const result = { ...trained.result!, tables: [{ ...comparison!, rows }] };
    expect(headline({ ...ml, tasks: [{ ...trained, result }] }, ENGLISH)).toBe(
      "Predicts price with an R² of 0.9",
    );
  });

  it("says when no model was good enough", () => {
    const result = {
      ...trained.result!,
      facts: facts({
        Target: "price",
        "Training rows": 80,
        "Test rows": 20,
        "Recommended model": null,
      }),
    };
    expect(headline({ ...ml, tasks: [{ ...trained, result }] }, ENGLISH)).toBe(
      "No model predicts price better than the baseline",
    );
  });
});

describe("plotScale", () => {
  it("uses the same scale on both axes, with round marks", () => {
    const scale = plotScale([10, 20, 30, 40], [12, 18, 31, 44]);
    expect(scale.root).toBe(false);
    expect(scale.position(0)).toBe(0);
    expect(scale.position(44)).toBe(1);
    expect(scale.ticks).toEqual([0, 10, 20, 30, 40]);
  });

  it("switches to a square root when a few huge values would crush the rest", () => {
    const scale = plotScale([4, 5, 6, 7, 400], [4, 5, 6, 7, 390]);
    expect(scale.root).toBe(true);
    expect(scale.position(100)).toBeCloseTo(0.5);
    expect(scale.ticks[0]).toBe(0);
    for (let i = 1; i < scale.ticks.length; i++) {
      const gap = scale.position(scale.ticks[i]!) - scale.position(scale.ticks[i - 1]!);
      expect(gap).toBeGreaterThanOrEqual(0.12);
    }
  });

  it("keeps predictions below zero on the plot", () => {
    const scale = plotScale([1, 2, 3, 100], [-4, 2, 3, 90]);
    expect(scale.position(-4)).toBe(0);
    expect(scale.position(0)).toBeGreaterThan(0);
  });

  it("does not break when every value is the same", () => {
    const scale = plotScale([5, 5], [5, 5]);
    expect(scale.position(5)).toBeGreaterThan(0);
    expect(Number.isFinite(scale.position(5))).toBe(true);
  });
});

describe("ModelOutcome", () => {
  it("writes every number of the drawing as text", () => {
    render(<ModelOutcome result={modelResult(ml)!} />);
    const models = within(screen.getByRole("list", { name: "CV RMSE" })).getAllByRole("listitem");
    expect(models.map((item) => item.textContent)).toEqual([
      "Linear regression, recommended3.5",
      "Random forest3.9",
      "Baseline (mean)12",
    ]);
    // 2 pontos desenhados de 20 linhas de teste: a tela avisa que é uma amostra.
    expect(screen.getByText(/The 2 loose rows are a sample of the 20 test rows/)).toHaveTextContent(
      "The 80 rows at the bottom trained the model.",
    );
  });
});

describe("RunProgress", () => {
  const overview = task({
    title: "Overview",
    result: { facts: facts({ Rows: 5177, Columns: 9 }) },
    started_at: "2026-12-25T10:00:00.000Z",
    finished_at: "2026-12-25T10:00:00.009Z",
  });

  it("marks the step that is running and what the finished ones found", () => {
    render(
      <RunProgress
        tasks={[
          overview,
          task({ title: "Forest", agent: "anomaly_detector", status: "running" }),
          task({ title: "LOF", status: "pending" }),
        ]}
      />,
    );
    const steps = within(screen.getByRole("list", { name: "Steps of the analysis" }));
    const [first, second, third] = steps.getAllByRole("listitem");
    expect(first).toHaveTextContent("OverviewColumns: 99 ms");
    expect(second).toHaveAttribute("aria-current", "step");
    expect(second).toHaveTextContent("Anomaly detector working");
    expect(third).toHaveTextContent("waiting");
    expect(screen.getByText("5,177 rows")).toBeInTheDocument();
  });

  it("separates the rows a detector flagged", () => {
    const detection = task({
      title: "IQR",
      result: {
        facts: facts({ Method: "IQR fences", "Rows checked": 5177, "Anomalies found": 206 }),
      },
    });
    render(<RunProgress tasks={[overview, detection]} />);
    expect(screen.getByText("4,971 rows")).toBeInTheDocument();
    expect(screen.getByText("206")).toBeInTheDocument();
    expect(screen.getByText("unusual rows by IQR fences")).toBeInTheDocument();
  });

  it("does not invent a row count before the first step reports it", () => {
    render(<RunProgress tasks={[task({ status: "running" })]} />);
    expect(screen.getByText("Reading the rows of the dataset.")).toBeInTheDocument();
  });
});
