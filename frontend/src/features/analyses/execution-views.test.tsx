import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";

import { LocaleProvider } from "@/i18n";

import { useAnalysis, type AnalysisDetail, type AnalysisTask } from "./api";
import { AnalysisPlan } from "./analysis-plan";
import { AnalysisView } from "./analysis-view";
import type { AnalysisEvent } from "./events";
import { ExecutionTimeline } from "./execution-timeline";
import { COLUMN_GAP, layoutPlan, NODE_HEIGHT, NODE_WIDTH, ROW_GAP } from "./plan-layout";
import { barGeometry, buildTimeline } from "./timeline";

vi.mock("./api", async (importOriginal) => ({
  ...(await importOriginal<typeof import("./api")>()),
  useAnalysis: vi.fn(),
  useCancelAnalysis: () => ({ mutateAsync: vi.fn(), isPending: false }),
}));
vi.mock("./events", async (importOriginal) => ({
  ...(await importOriginal<typeof import("./events")>()),
  useAnalysisEvents: () => ({ events: [], state: "closed" }),
}));
// O Plotly não roda no jsdom; aqui basta saber que o gráfico foi pedido.
vi.mock("./chart-view", () => ({
  ChartView: ({ chart }: { chart: { title: string } }) => <figure>{chart.title}</figure>,
}));

function task(key: string, overrides: Partial<AnalysisTask> = {}): AnalysisTask {
  return {
    id: `id-${key}`,
    key,
    position: Number(key.replace(/\D/g, "")) || 0,
    title: `Step ${key}`,
    agent: "data_analyst",
    tool: "summary_statistics",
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

function event(
  sequence: number,
  event_type: string,
  created_at: string,
  task_key: string | null = null,
  payload: Record<string, unknown> = {},
): AnalysisEvent {
  return { sequence, event_type, task_key, payload, created_at };
}

describe("layoutPlan", () => {
  it("places each step one column after the deepest step it depends on", () => {
    const layout = layoutPlan([
      task("t1"),
      task("t2"),
      task("t3", { depends_on: ["t1"] }),
      task("t4", { depends_on: ["t1", "t3"] }),
    ]);
    const column = Object.fromEntries(layout.nodes.map((n) => [n.step.key, [n.column, n.row]]));
    expect(column).toEqual({ t1: [0, 0], t2: [0, 1], t3: [1, 0], t4: [2, 0] });
    expect(layout.edges.map((e) => `${e.from}->${e.to}`)).toEqual(["t1->t3", "t1->t4", "t3->t4"]);
    expect(layout.width).toBe(3 * NODE_WIDTH + 2 * COLUMN_GAP);
    expect(layout.height).toBe(2 * NODE_HEIGHT + ROW_GAP);
    // A linha sai do meio do lado direito da dependência.
    expect(layout.edges[0]!.path.startsWith(`M ${NODE_WIDTH} ${NODE_HEIGHT / 2}`)).toBe(true);
  });

  it("does not hang on a cycle or an unknown dependency", () => {
    const layout = layoutPlan([
      task("t1", { depends_on: ["t2"] }),
      task("t2", { depends_on: ["t1", "missing"] }),
    ]);
    expect(layout.nodes).toHaveLength(2);
  });

  it("is empty without steps", () => {
    expect(layoutPlan([])).toMatchObject({ nodes: [], edges: [], width: 0, height: 0 });
  });
});

describe("buildTimeline", () => {
  const tasks = [
    task("t1", { started_at: "2026-12-21T10:00:00.000Z", finished_at: "2026-12-21T10:00:09.000Z" }),
    task("t2", { status: "failed", error_message: "stored reason" }),
    task("t3", { status: "pending" }),
  ];

  it("prefers the events and the duration measured by the server", () => {
    const timeline = buildTimeline(tasks, [
      event(1, "analysis.planning", "2026-12-21T10:00:00.000Z"),
      event(2, "analysis.planned", "2026-12-21T10:00:01.000Z"),
      event(3, "task.started", "2026-12-21T10:00:01.000Z", "t1"),
      event(4, "task.completed", "2026-12-21T10:00:03.000Z", "t1", { duration_ms: 1850 }),
      event(5, "task.started", "2026-12-21T10:00:03.000Z", "t2"),
      event(6, "task.failed", "2026-12-21T10:00:04.000Z", "t2", {
        duration_ms: 900,
        message: "The column is empty.",
      }),
      event(7, "analysis.failed", "2026-12-21T10:00:05.000Z"),
    ]);
    const [first, second, third] = timeline.rows;
    expect(first).toMatchObject({ durationMs: 1850, start: Date.parse("2026-12-21T10:00:01Z") });
    expect(second).toMatchObject({ durationMs: 900, message: "The column is empty." });
    expect(third).toMatchObject({ start: null, end: null, durationMs: null });
    expect(timeline.origin).toBe(Date.parse("2026-12-21T10:00:00Z"));
    expect(timeline.plannedAt).toBe(Date.parse("2026-12-21T10:00:01Z"));
    expect(timeline.endedAt).toBe(Date.parse("2026-12-21T10:00:05Z"));
  });

  it("falls back to the dates stored on each step without events", () => {
    const timeline = buildTimeline(tasks, []);
    expect(timeline.rows[0]).toMatchObject({ durationMs: 9000 });
    expect(timeline.rows[1]).toMatchObject({ message: "stored reason" });
    expect(timeline.endedAt).toBeNull();
  });

  it("draws bars in proportion to the whole run", () => {
    expect(barGeometry({ start: 0, end: 500 }, 0, 1000)).toEqual({ left: 0, width: 50 });
    expect(barGeometry({ start: 500, end: null }, 0, 1000)).toEqual({ left: 50, width: 50 });
    // Um passo muito rápido ainda aparece.
    expect(barGeometry({ start: 1000, end: 1000 }, 0, 1000)).toEqual({ left: 99, width: 1 });
    expect(barGeometry({ start: null, end: null }, 0, 1000)).toBeNull();
  });
});

describe("plan and timeline views", () => {
  it("tells screen readers which steps each step waits for", () => {
    render(<AnalysisPlan tasks={[task("t1"), task("t2", { depends_on: ["t1"] })]} />);
    const plan = screen.getByRole("region", { name: "Plan diagram" });
    const items = within(plan).getAllByRole("listitem");
    expect(items[1]).toHaveTextContent("after step 1");
  });

  it("uses the plural in both languages when a step waits for several", () => {
    const tasks = [task("t1"), task("t2"), task("t3", { depends_on: ["t1", "t2"] })];
    const lastItem = () => screen.getAllByRole("listitem").at(-1);
    const { unmount } = render(<AnalysisPlan tasks={tasks} />);
    expect(lastItem()).toHaveTextContent("after steps 1, 2");
    unmount();
    render(
      <LocaleProvider initialLocale="pt">
        <AnalysisPlan tasks={tasks} />
      </LocaleProvider>,
    );
    expect(lastItem()).toHaveTextContent("depois dos passos 1, 2");
  });

  it("lists each step with its agent, duration and outcome", () => {
    render(
      <ExecutionTimeline
        tasks={[task("t1"), task("t2", { status: "skipped", error_message: "Needs step 1." })]}
        events={[
          event(1, "task.started", "2026-12-21T10:00:00.000Z", "t1"),
          event(2, "task.completed", "2026-12-21T10:00:04.200Z", "t1", { duration_ms: 4200 }),
        ]}
      />,
    );
    const rows = within(screen.getByRole("list", { name: "Timeline" })).getAllByRole("listitem");
    expect(rows[0]).toHaveTextContent(/Data analyst, .*4\.2 s/);
    expect(rows[0]).toHaveTextContent("Done");
    expect(rows[1]).toHaveTextContent("Needs step 1.");
  });
});

describe("result tabs", () => {
  function show(data: Partial<AnalysisDetail>) {
    vi.mocked(useAnalysis).mockReturnValue({
      isPending: false,
      isError: false,
      data: {
        id: "a1",
        analysis_type: "exploratory",
        status: "completed",
        question: null,
        target_column: null,
        report: null,
        planner: "template",
        plan_note: null,
        llm_model: null,
        error_message: null,
        dataset_id: "d1",
        dataset_name: "vendas.csv",
        project_id: "p1",
        project_name: "Vendas",
        created_at: new Date().toISOString(),
        started_at: null,
        finished_at: null,
        tasks: [],
        ...data,
      },
    } as never);
    render(<AnalysisView analysisId="a1" />);
  }

  it("shows only the tabs that have content", () => {
    show({ tasks: [task("t1")] });
    const tabs = within(screen.getByRole("tablist", { name: "Results" })).getAllByRole("tab");
    expect(tabs.map((tab) => tab.textContent)).toEqual(["Steps", "Plan & timeline"]);
  });

  it("explains a timeline whose event log was removed by retention", async () => {
    const user = userEvent.setup();
    // O mock de useAnalysisEvents devolve a conexão fechada e nenhum evento.
    show({ tasks: [task("t1")] });
    await user.click(screen.getByRole("tab", { name: "Plan & timeline" }));
    expect(
      screen.getByText(/event log of this analysis was removed after the retention period/),
    ).toBeInTheDocument();
    expect(screen.getByRole("list", { name: "Timeline" })).toBeInTheDocument();
  });

  it("opens on the report and gathers every chart in one tab", async () => {
    const user = userEvent.setup();
    const chart = { kind: "bar", title: "Rows per region", x_label: "", y_label: "", series: [] };
    show({
      report: { highlights: [], problems: [] },
      tasks: [
        task("t1", {
          result: { facts: [], tables: [], notes: [], charts: [chart] },
        } as Partial<AnalysisTask>),
      ],
    });
    const tabs = within(screen.getByRole("tablist", { name: "Results" })).getAllByRole("tab");
    expect(tabs.map((tab) => tab.textContent)).toEqual([
      "Report",
      "Steps",
      "Charts",
      "Plan & timeline",
    ]);
    expect(screen.getByRole("tab", { name: "Report" })).toHaveAttribute("aria-selected", "true");

    await user.click(screen.getByRole("tab", { name: "Charts" }));
    const charts = screen.getByRole("region", { name: "Step t1" });
    expect(within(charts).getByText("Rows per region")).toBeInTheDocument();
  });
});
