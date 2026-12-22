import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

import type { ColumnProfile, DatasetVersion } from "@/features/datasets/api";

import { StartAnalysis } from "./start-analysis";

// O formulário só monta o pedido; aqui conferimos o que ele envia.
const mutateAsync = vi.fn();
vi.mock("./api", async (importOriginal) => ({
  ...(await importOriginal<typeof import("./api")>()),
  useStartAnalysis: () => ({ mutateAsync, isPending: false, isError: false }),
}));
vi.mock("@/features/system/capabilities", () => ({
  useCapabilities: () => ({ data: { llm_configured: false }, isSuccess: true }),
}));
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn() }) }));
// A versão 1 (antiga) não tem a coluna "preco"; só tem "quantidade".
vi.mock("@/features/datasets/api", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/features/datasets/api")>()),
  useDatasetVersion: (_datasetId: string, number: number | null) => ({
    data: number === 1 ? { profile: { columns: [column("quantidade", "numeric")] } } : undefined,
  }),
}));

function column(name: string, kind: ColumnProfile["kind"]): ColumnProfile {
  return {
    name,
    kind,
    dtype: "x",
    missing: 0,
    missing_pct: 0,
    unique: 2,
    numeric: null,
    histogram: null,
    top_values: null,
    date_range: null,
  };
}

const columns = [
  column("preco", "numeric"),
  column("data", "datetime"),
  column("cor", "categorical"),
];

beforeEach(() => {
  mutateAsync.mockReset();
  mutateAsync.mockResolvedValue({ id: "a1" });
});

describe("StartAnalysis", () => {
  it("asks for a target column only for machine learning", async () => {
    render(<StartAnalysis datasetId="d1" columns={columns} />);
    expect(screen.queryByLabelText("Column to predict")).toBeNull();

    await userEvent.click(screen.getByRole("radio", { name: /Machine learning/ }));
    const select = screen.getByLabelText("Column to predict");
    // Datas não podem ser alvo: ficam fora da lista.
    const options = Array.from(select.querySelectorAll("option")).map((o) => o.textContent);
    expect(options).toEqual(["None: find groups", "preco", "cor"]);

    await userEvent.selectOptions(select, "preco");
    await userEvent.click(screen.getByRole("button", { name: "Run analysis" }));
    expect(mutateAsync).toHaveBeenCalledWith({
      analysis_type: "machine_learning",
      question: null,
      target_column: "preco",
      dataset_version_id: null,
    });
  });

  it("does not send a target for other types", async () => {
    render(<StartAnalysis datasetId="d1" columns={columns} />);
    await userEvent.click(screen.getByRole("radio", { name: /Machine learning/ }));
    await userEvent.selectOptions(screen.getByLabelText("Column to predict"), "cor");
    await userEvent.click(screen.getByRole("radio", { name: /Exploratory/ }));
    await userEvent.click(screen.getByRole("button", { name: "Run analysis" }));
    expect(mutateAsync).toHaveBeenCalledWith({
      analysis_type: "exploratory",
      question: null,
      target_column: null,
      dataset_version_id: null,
    });
  });

  it("hides the version choice when there is only one version", () => {
    render(<StartAnalysis datasetId="d1" columns={columns} versions={[version(1, "v1")]} />);
    expect(screen.queryByLabelText("Dataset version")).toBeNull();
  });

  it("analyses an older version with that version's columns", async () => {
    render(
      <StartAnalysis
        datasetId="d1"
        columns={columns}
        versions={[version(2, "v2"), version(1, "v1")]}
      />,
    );
    const choice = screen.getByLabelText("Dataset version");
    expect(choice).toHaveValue("2"); // a atual vem marcada
    await userEvent.selectOptions(choice, "1");
    await userEvent.click(screen.getByRole("radio", { name: /Machine learning/ }));
    const targets = screen.getByLabelText("Column to predict");
    const options = Array.from(targets.querySelectorAll("option")).map((o) => o.textContent);
    expect(options).toEqual(["None: find groups", "quantidade"]);

    await userEvent.selectOptions(targets, "quantidade");
    await userEvent.click(screen.getByRole("button", { name: "Run analysis" }));
    expect(mutateAsync).toHaveBeenCalledWith({
      analysis_type: "machine_learning",
      question: null,
      target_column: "quantidade",
      dataset_version_id: "v1",
    });
  });
});

function version(number: number, id: string): DatasetVersion {
  return {
    id,
    version_number: number,
    status: "ready",
    error_message: null,
    row_count: 3,
    column_count: 2,
    base_version: number === 1 ? null : 1,
    operations: [],
    results: [],
    created_at: "2026-12-22T10:00:00Z",
  };
}
