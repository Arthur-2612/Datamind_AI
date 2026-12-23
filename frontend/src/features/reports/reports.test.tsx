import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { useAnalysis, type AnalysisDetail } from "@/features/analyses/api";
import { api } from "@/services/api-client";

import { fileNameFrom, useReports } from "./api";
import { ReportViewer } from "./report-viewer";
import { PAGE_SIZE, ReportsView } from "./reports-view";

vi.mock("@/services/api-client", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/services/api-client")>()),
  api: { GET: vi.fn() },
}));
vi.mock("@/features/analyses/api", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/features/analyses/api")>()),
  useAnalysis: vi.fn(),
}));
vi.mock("./api", async (importOriginal) => ({
  ...(await importOriginal<typeof import("./api")>()),
  useReports: vi.fn(),
}));
vi.mock("@/features/projects/api", () => ({
  useProjects: () => ({ data: [{ id: "p1", name: "Vendas" }] }),
}));

function analysis(overrides: Partial<AnalysisDetail> = {}): AnalysisDetail {
  return {
    id: "a1",
    analysis_type: "exploratory",
    status: "completed",
    question: "Which region sells more?",
    target_column: null,
    report: {
      highlights: [
        { task: "Column overview", agent: "data_engineer", facts: [{ label: "Rows", value: 6 }] },
      ],
      problems: [],
    },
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
    created_at: "2026-12-21T10:00:00.000Z",
    started_at: "2026-12-21T10:00:00.000Z",
    finished_at: "2026-12-21T10:00:04.000Z",
    tasks: [
      {
        id: "t-1",
        key: "t1",
        position: 0,
        title: "Column overview",
        agent: "data_engineer",
        tool: "column_overview",
        params: {},
        depends_on: [],
        status: "completed",
        result: {
          facts: [{ label: "Rows", value: 6 }],
          tables: [{ title: "Columns", columns: ["Column", "Type"], rows: [["preco", "numeric"]] }],
          charts: [],
          notes: [],
        },
        interpretation: null,
        error_message: null,
        started_at: null,
        finished_at: null,
      },
    ],
    ...overrides,
  };
}

function renderWithClient(ui: React.ReactElement) {
  const client = new QueryClient({ defaultOptions: { mutations: { retry: false } } });
  return render(<QueryClientProvider client={client}>{ui}</QueryClientProvider>);
}

describe("fileNameFrom", () => {
  it("reads the name the server sent", () => {
    expect(fileNameFrom('attachment; filename="vendas-report.pdf"', "report.pdf")).toBe(
      "vendas-report.pdf",
    );
    expect(fileNameFrom(null, "report.pdf")).toBe("report.pdf");
  });
});

describe("report viewer", () => {
  beforeEach(() => {
    vi.mocked(useAnalysis).mockReturnValue({
      isPending: false,
      isError: false,
      data: analysis(),
    } as never);
    URL.createObjectURL = vi.fn(() => "blob:report");
    URL.revokeObjectURL = vi.fn();
  });
  afterEach(() => vi.mocked(api.GET).mockReset());

  it("shows the report and the results of each step", () => {
    renderWithClient(<ReportViewer analysisId="a1" />);
    expect(
      screen.getByRole("heading", { level: 1, name: "Exploratory analysis report" }),
    ).toBeVisible();
    expect(screen.getByText("Which region sells more?")).toBeVisible();
    const step = screen.getByRole("region", { name: "Column overview" });
    expect(within(step).getByRole("table")).toHaveTextContent("preco");
  });

  it("downloads the PDF and a table as CSV through the API client", async () => {
    const user = userEvent.setup();
    const click = vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(() => {});
    vi.mocked(api.GET).mockResolvedValue({
      data: new Blob(["%PDF"]),
      response: new Response(null, {
        headers: { "content-disposition": 'attachment; filename="vendas.pdf"' },
      }),
    } as never);
    renderWithClient(<ReportViewer analysisId="a1" />);

    await user.click(screen.getByRole("button", { name: "Download PDF" }));
    await waitFor(() => expect(click).toHaveBeenCalledTimes(1));
    expect(api.GET).toHaveBeenLastCalledWith("/api/v1/reports/{analysis_id}/download", {
      params: { path: { analysis_id: "a1" }, query: { format: "pdf" } },
      parseAs: "blob",
    });

    await user.click(screen.getByRole("button", { name: "CSV download of Columns" }));
    await waitFor(() => expect(click).toHaveBeenCalledTimes(2));
    expect(api.GET).toHaveBeenLastCalledWith("/api/v1/reports/{analysis_id}/download", {
      params: { path: { analysis_id: "a1" }, query: { format: "csv", task: "t1", table: 0 } },
      parseAs: "blob",
    });
    click.mockRestore();
  });

  it("says when the download fails", async () => {
    const user = userEvent.setup();
    vi.mocked(api.GET).mockResolvedValue({
      error: { error: { code: "report_not_found", message: "Report not found." } },
      response: new Response(null, { status: 404 }),
    } as never);
    renderWithClient(<ReportViewer analysisId="a1" />);
    const button = screen.getByRole("button", { name: "Download PDF" });
    await user.click(button);
    await waitFor(() => expect(button).toBeEnabled());
    expect(URL.createObjectURL).not.toHaveBeenCalled();
  });

  it("explains that a running analysis has no report yet", () => {
    vi.mocked(useAnalysis).mockReturnValue({
      isPending: false,
      isError: false,
      data: analysis({ status: "running", report: null }),
    } as never);
    renderWithClient(<ReportViewer analysisId="a1" />);
    expect(screen.getByText("No report yet")).toBeVisible();
    expect(screen.getByText(/still running/)).toBeVisible();
    expect(screen.queryByRole("button", { name: "Download PDF" })).toBeNull();
  });
});

describe("reports list", () => {
  beforeEach(() => {
    vi.mocked(useReports).mockReturnValue({
      isPending: false,
      isError: false,
      isFetching: false,
      data: [analysis()],
    } as never);
  });

  it("lists reports and filters them by project", async () => {
    const user = userEvent.setup();
    renderWithClient(<ReportsView />);
    expect(useReports).toHaveBeenLastCalledWith({ limit: PAGE_SIZE });
    expect(screen.getByRole("link", { name: "Exploratory analysis report" })).toHaveAttribute(
      "href",
      "/reports/a1",
    );
    expect(
      screen.getByRole("button", { name: "PDF of Exploratory analysis report for vendas.csv" }),
    ).toBeEnabled();

    await user.selectOptions(screen.getByLabelText("Project"), "p1");
    expect(useReports).toHaveBeenLastCalledWith({ limit: PAGE_SIZE, project_id: "p1" });
  });

  it("invites to run an analysis when there are no reports", () => {
    vi.mocked(useReports).mockReturnValue({
      isPending: false,
      isError: false,
      isFetching: false,
      data: [],
    } as never);
    renderWithClient(<ReportsView />);
    expect(screen.getByText("No reports yet")).toBeVisible();
    expect(screen.getByRole("link", { name: "Go to datasets" })).toHaveAttribute(
      "href",
      "/datasets",
    );
  });
});
