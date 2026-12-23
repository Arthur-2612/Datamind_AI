import { render, screen, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { isActive, useAnalysis, type AnalysisDetail, type AnalysisTask } from "./api";
import { AnalysisView, plannerText } from "./analysis-view";
import { TaskStatusBadge } from "./labels";
import { numericColumnIndexes, ToolResultView, valueText } from "./tool-result";
import { ENGLISH } from "@/i18n";

// A página de análise usa os hooks da API; aqui eles devolvem dados prontos.
vi.mock("./api", async (importOriginal) => ({
  ...(await importOriginal<typeof import("./api")>()),
  useAnalysis: vi.fn(),
  useCancelAnalysis: () => ({ mutateAsync: vi.fn(), isPending: false }),
}));

// Os eventos ao vivo têm testes próprios (events.test.tsx).
vi.mock("./events", async (importOriginal) => ({
  ...(await importOriginal<typeof import("./events")>()),
  useAnalysisEvents: () => ({ events: [], state: "live" }),
}));

function task(overrides: Partial<AnalysisTask>): AnalysisTask {
  return {
    id: crypto.randomUUID(),
    key: "t1",
    position: 0,
    title: "Missing values",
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

function analysis(overrides: Partial<AnalysisDetail>): AnalysisDetail {
  return {
    id: "a1",
    analysis_type: "exploratory",
    status: "completed",
    question: null,
    target_column: null,
    report: null,
    planner: "template",
    plan_note: null,
    llm_model: null,
    language: "en",
    error_message: null,
    dataset_id: "d1",
    dataset_name: "vendas.csv",
    dataset_version_id: "v1",
    dataset_version_number: 1,
    project_id: "p1",
    project_name: "Vendas",
    created_at: new Date().toISOString(),
    started_at: null,
    finished_at: null,
    tasks: [],
    ...overrides,
  };
}

function showAnalysis(data: AnalysisDetail) {
  vi.mocked(useAnalysis).mockReturnValue({
    isPending: false,
    isError: false,
    data,
  } as unknown as ReturnType<typeof useAnalysis>);
  render(<AnalysisView analysisId={data.id} />);
}

beforeEach(() => vi.mocked(useAnalysis).mockReset());

describe("result values", () => {
  it.each([
    [null, "—"],
    [true, "Yes"],
    [1234.5678, "1,234.57"],
    ["Norte", "Norte"],
  ] as const)("%s -> %s", (value, expected) => {
    expect(valueText(value, ENGLISH)).toBe(expected);
  });

  it("finds columns where every filled value is a number", () => {
    const rows = [
      ["a", 1, null],
      ["b", null, "x"],
    ];
    expect([...numericColumnIndexes(rows, 3)]).toEqual([1]);
  });
});

describe("analysis status", () => {
  it("treats queued, planning and running as active", () => {
    expect(isActive({ status: "queued" })).toBe(true);
    expect(isActive({ status: "planning" })).toBe(true);
    expect(isActive({ status: "running" })).toBe(true);
    expect(isActive({ status: "completed" })).toBe(false);
    expect(isActive({ status: "cancelled" })).toBe(false);
  });

  it("labels task statuses and the planner", () => {
    render(<TaskStatusBadge status="skipped" />);
    expect(screen.getByText("Skipped")).toBeInTheDocument();
    expect(plannerText({ planner: "ai", llm_model: "gemini-x" }, ENGLISH.t)).toBe(
      "Plan written by gemini-x.",
    );
    expect(plannerText({ planner: "template", llm_model: null }, ENGLISH.t)).toMatch(
      /fixed template/,
    );
  });
});

describe("ToolResultView", () => {
  it("shows facts, tables and notes as computed by the server", () => {
    render(
      <ToolResultView
        result={{
          facts: [{ label: "Rows", value: 20 }],
          tables: [{ title: "By region", columns: ["Region", "Mean"], rows: [["Sul", 10.5]] }],
          notes: ["Two columns were ignored."],
        }}
      />,
    );
    expect(screen.getByText("Rows").nextSibling).toHaveTextContent("20");
    const table = screen.getByText("By region").closest("figure") as HTMLElement;
    expect(within(table).getByRole("cell", { name: "10.5" })).toHaveClass("text-right");
    expect(screen.getByText("Two columns were ignored.")).toBeInTheDocument();
  });
});

describe("AnalysisView", () => {
  it("shows each step with its interpretation and a failed step's reason", () => {
    showAnalysis(
      analysis({
        planner: "ai",
        llm_model: "gemini-x",
        question: "Which region sells more?",
        tasks: [
          task({
            key: "t1",
            result: { facts: [{ label: "Empty cells", value: 0 }] },
            interpretation: "No values are missing.",
          }),
          task({
            key: "t2",
            position: 1,
            title: "Price by region",
            agent: "data_analyst",
            status: "failed",
            error_message: "Column 'price' does not exist.",
          }),
        ],
      }),
    );
    expect(screen.getByText("Which region sells more?")).toBeInTheDocument();
    expect(screen.getByText(/Plan written by gemini-x\. 2 of 2 steps finished\./)).toBeVisible();
    expect(screen.getByText("No values are missing.")).toBeInTheDocument();
    expect(screen.getByText("Column 'price' does not exist.")).toHaveClass("text-danger");
    expect(screen.getByText("Data analyst")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Cancel analysis" })).not.toBeInTheDocument();
  });

  it("explains that there is no interpretation without a language model", () => {
    showAnalysis(analysis({ tasks: [task({ result: { facts: [] } })] }));
    expect(screen.getByText(/no written interpretation/)).toBeInTheDocument();
  });

  it("says when the AI wrote in another language than the screen", () => {
    showAnalysis(analysis({ llm_model: "gemini-x", language: "pt" }));
    expect(screen.getByText(/The AI wrote this analysis in Portuguese/)).toBeInTheDocument();
  });

  it("offers cancellation while running and waits for the plan", () => {
    showAnalysis(analysis({ status: "planning", planner: null }));
    expect(screen.getByRole("button", { name: "Cancel analysis" })).toBeEnabled();
    expect(screen.getByText(/Preparing the plan/)).toBeInTheDocument();
    expect(screen.queryByText(/no written interpretation/)).not.toBeInTheDocument();
  });

  it("shows why a failed analysis stopped", () => {
    showAnalysis(analysis({ status: "failed", error_message: "No task could be completed." }));
    expect(screen.getByRole("alert")).toHaveTextContent("No task could be completed.");
  });
});

describe("Report", () => {
  const highlights = [
    { task: "Column overview", agent: "data_engineer", facts: [{ label: "Rows", value: 1234 }] },
  ];

  it("shows the checked summary and the highlights", () => {
    showAnalysis(
      analysis({
        planner: "ai",
        llm_model: "gemini-x",
        report: {
          summary: "The dataset has 1,234 rows.",
          summary_note: null,
          highlights,
          problems: ["Trend: No reason was recorded."],
        },
      }),
    );
    const report = screen.getByRole("region", { name: "Report" });
    expect(within(report).getByText("The dataset has 1,234 rows.")).toBeInTheDocument();
    expect(within(report).getByText(/Every number was checked/)).toHaveTextContent("gemini-x");
    expect(within(report).getByText("Column overview")).toBeInTheDocument();
    expect(within(report).getByText("1,234")).toBeInTheDocument();
    expect(within(report).getByText("Trend: No reason was recorded.")).toBeInTheDocument();
  });

  it("explains a summary that was left out", () => {
    const note =
      "The written summary was left out because it used numbers that are not in the results.";
    showAnalysis(
      analysis({
        planner: "ai",
        llm_model: "gemini-x",
        report: { summary: null, summary_note: note, highlights, problems: [] },
      }),
    );
    expect(screen.getByText(note)).toBeInTheDocument();
    expect(screen.queryByText("Steps without results")).toBeNull();
  });
});
