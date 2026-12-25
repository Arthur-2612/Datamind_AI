import { render, screen, within } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import { useAgentStats, type AgentStats } from "./api";
import { AgentsView } from "./agents-view";

vi.mock("./api", async (importOriginal) => ({
  ...(await importOriginal<typeof import("./api")>()),
  useAgentStats: vi.fn(),
}));

function stats(overrides: Partial<AgentStats>): AgentStats {
  return {
    agent: "data_engineer",
    tools: [
      { name: "missing_values", title: "Missing values", description: "Counts.", heavy: false },
      { name: "isolation_forest", title: "Isolation forest", description: "Trees.", heavy: true },
    ],
    tasks_completed: 0,
    tasks_failed: 0,
    tasks_skipped: 0,
    success_rate: null,
    mean_duration_ms: null,
    median_duration_ms: null,
    last_run_at: null,
    ...overrides,
  };
}

function show(data: AgentStats[]) {
  vi.mocked(useAgentStats).mockReturnValue({ isPending: false, isError: false, data } as never);
  render(<AgentsView />);
}

describe("agents view", () => {
  it("shows the numbers computed by the server for each agent", () => {
    show([
      stats({
        tasks_completed: 3,
        tasks_failed: 1,
        tasks_skipped: 2,
        success_rate: 0.75,
        mean_duration_ms: 300,
        median_duration_ms: 4200,
        last_run_at: new Date().toISOString(),
      }),
      stats({ agent: "statistician" }),
    ]);
    const engineer = screen.getByLabelText("Data engineer metrics");
    expect(within(engineer).getByText("4")).toBeInTheDocument();
    expect(within(engineer).getByText("75%")).toBeInTheDocument();
    expect(within(engineer).getByText("300 ms")).toBeInTheDocument();
    expect(within(engineer).getByText("4.2 s")).toBeInTheDocument();
    expect(screen.getByText(/1 failed, 2 skipped/)).toBeInTheDocument();
    // Quem não rodou fica sem números.
    expect(screen.getByText("Not run yet.")).toBeInTheDocument();
    expect(screen.queryByText("No step has run yet.", { exact: false })).toBeNull();
    expect(screen.getAllByText(/Separate process/)).toHaveLength(2);
  });

  it("explains where the numbers come from when nothing has run", () => {
    show([stats({}), stats({ agent: "ml_engineer" })]);
    expect(screen.getByText(/No step has run yet/)).toBeInTheDocument();
    expect(screen.getAllByText("Not run yet.")).toHaveLength(2);
  });
});
