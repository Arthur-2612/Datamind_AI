import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

import {
  useAnalysis,
  useAnalysisHistory,
  type Analysis,
  type AnalysisDetail,
} from "@/features/analyses/api";

import { compareReports, sameValue } from "./compare";
import { HistoryView, PAGE_SIZE } from "./history-view";

vi.mock("@/features/analyses/api", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/features/analyses/api")>()),
  useAnalysisHistory: vi.fn(),
  useAnalysis: vi.fn(),
}));
vi.mock("@/features/projects/api", () => ({
  useProjects: () => ({ data: [{ id: "p1", name: "Vendas" }] }),
}));
vi.mock("@/features/datasets/api", () => ({
  useDatasets: () => ({ data: [{ id: "d1", original_filename: "vendas.csv" }] }),
}));

const NOW = new Date().toISOString();

function analysis(id: string, overrides: Partial<AnalysisDetail> = {}): AnalysisDetail {
  return {
    id,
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
    created_at: NOW,
    started_at: "2026-12-21T10:00:00.000Z",
    finished_at: "2026-12-21T10:00:04.200Z",
    tasks: [],
    ...overrides,
  };
}

function report(facts: [string, string, number | string | null][]): AnalysisDetail["report"] {
  return {
    highlights: facts.map(([task, label, value]) => ({
      task,
      agent: "data_analyst",
      facts: [{ label, value }],
    })),
  };
}

describe("compareReports", () => {
  it("lines up the facts of both reports by step and label", () => {
    const rows = compareReports(
      report([
        ["Column overview", "Rows", 4],
        ["Summary statistics", "Mean of preco", 25],
      ]),
      report([
        ["Column overview", "Rows", 4],
        ["Summary statistics", "Mean of preco", 30],
        ["Correlation", "Strongest pair", "preco, quantidade"],
      ]),
    );
    expect(rows.map((r) => [r.label, r.left, r.right, sameValue(r)])).toEqual([
      ["Rows", 4, 4, true],
      ["Mean of preco", 25, 30, false],
      ["Strongest pair", undefined, "preco, quantidade", false],
    ]);
  });

  it("is empty when neither analysis has a report", () => {
    expect(compareReports(null, null)).toEqual([]);
  });
});

describe("history view", () => {
  const list: Analysis[] = [
    analysis("a1"),
    analysis("a2", { analysis_type: "data_quality" }),
    analysis("a3", { status: "failed", finished_at: null }),
  ];

  beforeEach(() => {
    vi.mocked(useAnalysisHistory).mockReset();
    vi.mocked(useAnalysisHistory).mockReturnValue({
      isPending: false,
      isError: false,
      isFetching: false,
      data: list,
    } as never);
    vi.mocked(useAnalysis).mockImplementation(
      (id) =>
        ({
          isPending: false,
          isError: false,
          data: analysis(id, {
            report: report([["Summary statistics", "Mean of preco", id === "a1" ? 25 : 30]]),
          }),
        }) as never,
    );
  });

  it("sends the chosen filters to the server", async () => {
    const user = userEvent.setup();
    render(<HistoryView />);
    expect(useAnalysisHistory).toHaveBeenLastCalledWith({ limit: PAGE_SIZE });

    await user.selectOptions(screen.getByLabelText("Project"), "p1");
    await user.selectOptions(screen.getByLabelText("Analysis"), "data_quality");
    await user.selectOptions(screen.getByLabelText("Status"), "completed");
    expect(useAnalysisHistory).toHaveBeenLastCalledWith({
      limit: PAGE_SIZE,
      project_id: "p1",
      analysis_type: "data_quality",
      status: "completed",
    });

    await user.click(screen.getByRole("button", { name: "Clear filters" }));
    expect(useAnalysisHistory).toHaveBeenLastCalledWith({ limit: PAGE_SIZE });
  });

  it("shows durations from the recorded dates", () => {
    render(<HistoryView />);
    const rows = screen.getAllByRole("row");
    expect(rows[1]).toHaveTextContent("4.2 s");
    // Sem data de fim, não há duração para mostrar.
    expect(rows[3]).toHaveTextContent("—");
  });

  it("compares two analyses side by side", async () => {
    const user = userEvent.setup();
    render(<HistoryView />);
    const boxes = screen.getAllByRole("checkbox", { name: /^Compare/ });

    await user.click(boxes[0]!);
    expect(screen.getByText("1 analysis selected. Pick one more to compare.")).toBeInTheDocument();
    await user.click(boxes[1]!);

    const comparison = screen.getByRole("region", { name: "Comparison" });
    const row = within(comparison).getByRole("row", { name: /Mean of preco/ });
    expect(row).toHaveTextContent("25");
    expect(row).toHaveTextContent("30");
    // Com duas escolhidas, a terceira fica bloqueada até liberar uma vaga.
    expect(boxes[2]).toBeDisabled();

    await user.click(within(comparison).getByRole("button", { name: "Clear comparison" }));
    expect(screen.queryByRole("region", { name: "Comparison" })).toBeNull();
    expect(boxes[2]).toBeEnabled();
  });

  it("tells apart an empty history from filters that match nothing", async () => {
    vi.mocked(useAnalysisHistory).mockReturnValue({
      isPending: false,
      isError: false,
      data: [],
    } as never);
    const user = userEvent.setup();
    render(<HistoryView />);
    expect(screen.getByText("No analyses yet")).toBeInTheDocument();

    await user.selectOptions(screen.getByLabelText("Status"), "failed");
    expect(screen.getByText("No analysis matches these filters")).toBeInTheDocument();
  });
});
