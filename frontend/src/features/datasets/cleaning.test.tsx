import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { ApiError } from "@/services/api-client";

import type { ColumnProfile, DatasetVersion, DatasetVersionDetail } from "./api";
import {
  baseFact,
  columnsAt,
  describeChanges,
  describeStep,
  newStep,
  parseFillValue,
  stepProblem,
  type StepColumn,
} from "./cleaning";
import { CleaningEditor } from "./cleaning-editor";
import { VersionsPanel } from "./versions-panel";

const mutateAsync = vi.fn();
const versionsQuery = vi.fn();
vi.mock("./api", async (importOriginal) => ({
  ...(await importOriginal<typeof import("./api")>()),
  useCleanDataset: () => ({ mutateAsync, isPending: false }),
  useDatasetVersions: () => versionsQuery(),
  useDatasetVersion: () => ({ isPending: false, isError: false, data: baseDetail }),
}));
vi.mock("@/components/ui/toaster", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));

function column(name: string, kind: ColumnProfile["kind"], missing = 0): ColumnProfile {
  return {
    name,
    kind,
    dtype: "x",
    missing,
    missing_pct: 0,
    unique: 2,
    numeric: null,
    histogram: null,
    top_values: null,
    date_range: null,
  };
}

const BASE: StepColumn[] = [
  { name: "produto", kind: "categorical" },
  { name: "preco", kind: "numeric" },
  { name: "quantidade", kind: "text" },
];

function version(overrides: Partial<DatasetVersion>): DatasetVersion {
  return {
    id: "v1",
    version_number: 1,
    status: "ready",
    error_message: null,
    row_count: 6,
    column_count: 3,
    base_version: null,
    operations: [],
    results: [],
    created_at: new Date().toISOString(),
    ...overrides,
  };
}

const baseDetail: DatasetVersionDetail = {
  ...version({}),
  profile: {
    row_count: 6,
    column_count: 3,
    missing_cells: 1,
    duplicate_rows: 1,
    columns: [
      column("produto", "categorical"),
      column("preco", "numeric", 1),
      column("quantidade", "text"),
    ],
    alerts: [],
  },
};

beforeEach(() => {
  mutateAsync.mockReset();
});

describe("cleaning rules", () => {
  it("follows the columns step by step", () => {
    const steps = [
      { operation: "remove_columns" as const, columns: ["quantidade"] },
      { operation: "convert_type" as const, column: "produto", to: "number" as const },
    ];
    expect(columnsAt(BASE, steps, 0).map((c) => c.name)).toEqual([
      "produto",
      "preco",
      "quantidade",
    ]);
    expect(columnsAt(BASE, steps, 1).map((c) => c.name)).toEqual(["produto", "preco"]);
    expect(columnsAt(BASE, steps, 2)).toEqual([
      { name: "produto", kind: "numeric" },
      { name: "preco", kind: "numeric" },
    ]);
  });

  it("explains what a step still needs", () => {
    expect(stepProblem({ operation: "remove_columns", columns: [] }, BASE)).toBe(
      "Choose at least one column to remove.",
    );
    expect(
      stepProblem(
        { operation: "remove_columns", columns: ["produto", "preco", "quantidade"] },
        BASE,
      ),
    ).toBe("At least one column must remain.");
    expect(
      stepProblem({ operation: "fill_empty", column: "preco", method: "value", value: null }, BASE),
    ).toBe("Type the value to fill empty cells with.");
    expect(stepProblem({ operation: "trim_text", columns: ["sumiu"] }, BASE)).toBe(
      "Column sumiu no longer exists at this step.",
    );
    expect(stepProblem(newStep("fill_empty", BASE), BASE)).toBeNull();
  });

  it("starts a fill with the median when there is a numeric column", () => {
    expect(newStep("fill_empty", BASE)).toEqual({
      operation: "fill_empty",
      column: "preco",
      method: "median",
    });
    expect(newStep("fill_empty", [BASE[0]!])).toEqual({
      operation: "fill_empty",
      column: "produto",
      method: "most_common",
    });
  });

  it("describes steps and the server's counts in words", () => {
    expect(describeStep({ operation: "fill_empty", column: "preco", method: "mean" })).toBe(
      "Fill empty cells in preco with the mean",
    );
    expect(describeStep({ operation: "remove_rows_with_empty", columns: [] })).toBe(
      "Remove rows with an empty cell in any column",
    );
    expect(describeChanges({ rows_removed: 1 })).toBe("1 row removed");
    expect(describeChanges({ column: "preco", cells_filled: 2, value: 27.5 })).toBe(
      "2 cells filled with 27.5",
    );
    expect(describeChanges({ column: "q", to: "number", values_emptied: 0 })).toBe(
      "every value converted",
    );
  });

  it("only states facts the base profile knows", () => {
    const profile = { duplicate_rows: 1, columns: [column("preco", "numeric", 3)] };
    expect(baseFact({ operation: "remove_duplicate_rows" }, profile, 1)).toBe(
      "Version 1 has 1 repeated row.",
    );
    expect(baseFact({ operation: "fill_empty", column: "preco", method: "mean" }, profile, 2)).toBe(
      "In version 2, preco has 3 empty cells.",
    );
    expect(baseFact({ operation: "trim_text", columns: [] }, profile, 1)).toBeNull();
  });

  it("parses the typed fill value by column type", () => {
    expect(parseFillValue("2,5", "numeric")).toBe(2.5);
    expect(parseFillValue("abc", "numeric")).toBeNull();
    expect(parseFillValue("true", "boolean")).toBe(true);
    expect(parseFillValue("  Sul ", "categorical")).toBe("Sul");
    expect(parseFillValue("   ", "text")).toBeNull();
  });
});

describe("CleaningEditor", () => {
  async function addStep(name: string) {
    await userEvent.selectOptions(screen.getByLabelText("Next step"), name);
    await userEvent.click(screen.getByRole("button", { name: "Add step" }));
  }

  it("reviews the recipe before sending it", async () => {
    mutateAsync.mockResolvedValue({});
    const onClose = vi.fn();
    render(
      <CleaningEditor datasetId="d1" versions={[version({})]} nextNumber={2} onClose={onClose} />,
    );
    expect(screen.getByRole("button", { name: "Review cleaning" })).toBeDisabled();

    await addStep("Remove repeated rows");
    expect(screen.getByText("Version 1 has 1 repeated row.")).toBeInTheDocument();
    await addStep("Fill empty cells");
    await userEvent.selectOptions(screen.getByLabelText("Fill with"), "mean");

    await userEvent.click(screen.getByRole("button", { name: "Review cleaning" }));
    const dialog = screen.getByRole("alertdialog", { name: "Create version 2?" });
    const items = within(dialog)
      .getAllByRole("listitem")
      .map((li) => li.textContent);
    expect(items).toEqual([
      "Remove repeated rows, keeping the first of each",
      "Fill empty cells in preco with the mean",
    ]);
    await userEvent.click(within(dialog).getByRole("button", { name: "Create version 2" }));
    expect(mutateAsync).toHaveBeenCalledWith({
      base_version: 1,
      operations: [
        { operation: "remove_duplicate_rows" },
        { operation: "fill_empty", column: "preco", method: "mean", value: null },
      ],
    });
    expect(onClose).toHaveBeenCalled();
  });

  it("shows the server's problems and keeps the recipe", async () => {
    mutateAsync.mockRejectedValue(
      new ApiError(422, "invalid_recipe", "The cleaning cannot run as described.", {
        problems: ["Step 1 (remove_columns): at least one column must remain."],
      }),
    );
    const onClose = vi.fn();
    render(
      <CleaningEditor datasetId="d1" versions={[version({})]} nextNumber={2} onClose={onClose} />,
    );
    await addStep("Remove repeated rows");
    await userEvent.click(screen.getByRole("button", { name: "Review cleaning" }));
    await userEvent.click(screen.getByRole("button", { name: "Create version 2" }));

    const alert = await screen.findByRole("alert");
    expect(alert).toHaveTextContent("The cleaning was not saved");
    expect(alert).toHaveTextContent("Step 1 (remove_columns): at least one column must remain.");
    expect(onClose).not.toHaveBeenCalled();
    expect(screen.getByText(/Step 1: Remove repeated rows/)).toBeInTheDocument();
  });

  it("removing a column hides it from later steps", async () => {
    render(
      <CleaningEditor datasetId="d1" versions={[version({})]} nextNumber={2} onClose={vi.fn()} />,
    );
    await addStep("Remove columns");
    await userEvent.click(screen.getByRole("checkbox", { name: "quantidade" }));
    await addStep("Trim spaces from text");
    const steps = screen.getAllByRole("listitem");
    // Só "produto" continua sendo texto no passo 2.
    const offered = within(steps[1]!)
      .getAllByRole("checkbox")
      .map((box) => box.closest("label")?.textContent);
    expect(offered).toEqual(["produto"]);
  });
});

describe("VersionsPanel", () => {
  it("lists versions with what each step changed", () => {
    versionsQuery.mockReturnValue({
      isPending: false,
      isError: false,
      data: [
        version({
          id: "v2",
          version_number: 2,
          base_version: 1,
          row_count: 5,
          operations: [{ operation: "remove_duplicate_rows" }],
          results: [{ operation: "remove_duplicate_rows", changes: { rows_removed: 1 } }],
        }),
        version({}),
      ],
    });
    render(<VersionsPanel datasetId="d1" />);
    const [newest, oldest] = screen.getAllByRole("listitem").filter((li) => li.querySelector("h3"));
    expect(newest).toHaveTextContent("Version 2");
    expect(newest).toHaveTextContent("Current");
    expect(newest).toHaveTextContent("Cleaned from version 1");
    expect(newest).toHaveTextContent(
      "Remove repeated rows, keeping the first of each: 1 row removed",
    );
    expect(oldest).toHaveTextContent("From the uploaded file");
    expect(oldest).not.toHaveTextContent("Current");
  });

  it("shows a failed cleaning and blocks a new one while another runs", () => {
    versionsQuery.mockReturnValue({
      isPending: false,
      isError: false,
      data: [
        version({ id: "v3", version_number: 3, status: "processing", row_count: null }),
        version({
          id: "v2",
          version_number: 2,
          status: "failed",
          error_message: "The cleaning would leave no rows; nothing was saved.",
        }),
        version({}),
      ],
    });
    render(<VersionsPanel datasetId="d1" />);
    expect(screen.getByRole("button", { name: "Clean data" })).toBeDisabled();
    expect(screen.getByText(/A cleaning is running/)).toBeInTheDocument();
    expect(
      screen.getByText("The cleaning would leave no rows; nothing was saved."),
    ).toBeInTheDocument();
    // A versão atual é a 1: a 3 ainda roda e a 2 falhou.
    const current = screen.getByText("Current").closest("li");
    expect(current).toHaveTextContent("Version 1");
  });

  it("offers a retry when the list fails", () => {
    versionsQuery.mockReturnValue({
      isPending: false,
      isError: true,
      error: new Error("offline"),
      refetch: vi.fn(),
      isFetching: false,
    });
    render(<VersionsPanel datasetId="d1" />);
    expect(screen.getByRole("button", { name: /Try again/ })).toBeInTheDocument();
  });
});
