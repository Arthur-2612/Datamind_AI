import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { api, ApiError } from "@/services/api-client";

import { useModel, useModels, type Model } from "./api";
import { canCompareWith, compareModels, differentData } from "./compare";
import { ModelView } from "./model-view";
import { ModelsView, PAGE_SIZE } from "./models-view";

vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn() }) }));
vi.mock("@/services/api-client", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/services/api-client")>()),
  api: { GET: vi.fn(), POST: vi.fn(), DELETE: vi.fn() },
}));
vi.mock("./api", async (importOriginal) => ({
  ...(await importOriginal<typeof import("./api")>()),
  useModels: vi.fn(),
  useModel: vi.fn(),
}));
vi.mock("@/features/projects/api", () => ({
  useProjects: () => ({ data: [{ id: "p1", name: "Vendas" }] }),
}));

function model(id: string, overrides: Partial<Model> = {}): Model {
  return {
    id,
    project_id: "p1",
    project_name: "Vendas",
    dataset_id: "d1",
    dataset_name: "vendas.csv",
    dataset_version_id: "v1",
    dataset_version_number: 1,
    analysis_id: "a1",
    name: "preco",
    model_version: 1,
    algorithm: "Linear regression",
    problem_type: "regression",
    target_column: "preco",
    features: ["quantidade", "cor", "promo"],
    metrics: [
      { name: "CV RMSE", value: 2, higher_is_better: false },
      { name: "Test R²", value: 0.9, higher_is_better: true },
    ],
    input_schema: [
      {
        name: "quantidade",
        type: "number",
        minimum: 0,
        maximum: 16,
        categories: [],
        all_categories_listed: true,
      },
      { name: "cor", type: "category", categories: ["azul", "verde"], all_categories_listed: true },
      { name: "promo", type: "boolean", categories: [], all_categories_listed: true },
    ],
    classes: [],
    training_rows: 48,
    created_at: "2026-12-21T10:00:00.000Z",
    ...overrides,
  };
}

function renderWithClient(ui: React.ReactElement) {
  const client = new QueryClient({ defaultOptions: { mutations: { retry: false } } });
  return render(<QueryClientProvider client={client}>{ui}</QueryClientProvider>);
}

describe("compareModels", () => {
  it("highlights the best value in the direction of each metric", () => {
    const rows = compareModels([
      model("m1"),
      model("m2", {
        metrics: [
          { name: "CV RMSE", value: 1, higher_is_better: false },
          { name: "Test R²", value: 0.9, higher_is_better: true },
          { name: "Test MAE", value: 0.5, higher_is_better: false },
        ],
      }),
    ]);
    expect(rows.map((r) => [r.name, r.values, [...r.best]])).toEqual([
      ["CV RMSE", [2, 1], [1]], // menor erro ganha
      ["Test R²", [0.9, 0.9], []], // empate: ninguém em destaque
      ["Test MAE", [undefined, 0.5], []], // só um tem a métrica
    ]);
  });

  it("knows when the data differs and when models can be compared", () => {
    expect(differentData([model("m1"), model("m2")])).toBe(false);
    expect(differentData([model("m1"), model("m2", { dataset_version_id: "v2" })])).toBe(true);
    const classifier = model("m3", { problem_type: "classification" });
    expect(canCompareWith([model("m1")], classifier)).toBe(false);
    expect(canCompareWith([], classifier)).toBe(true);
  });
});

describe("models list", () => {
  beforeEach(() => {
    vi.mocked(useModels).mockReturnValue({
      isPending: false,
      isError: false,
      isFetching: false,
      data: [
        model("m2", {
          model_version: 2,
          metrics: [{ name: "CV RMSE", value: 1, higher_is_better: false }],
        }),
        model("m1"),
        model("m3", { name: "churn", problem_type: "classification", algorithm: "Random forest" }),
      ],
    } as never);
  });

  it("compares models of the same problem type", async () => {
    const user = userEvent.setup();
    renderWithClient(<ModelsView />);
    expect(useModels).toHaveBeenLastCalledWith({ limit: PAGE_SIZE });
    expect(screen.getByRole("link", { name: "preco v2" })).toHaveAttribute("href", "/models/m2");

    await user.click(screen.getByRole("checkbox", { name: "Compare preco v2" }));
    // Outro tipo de problema não pode entrar na comparação.
    expect(screen.getByRole("checkbox", { name: "Compare churn v1" })).toBeDisabled();
    expect(screen.getByRole("status")).toHaveTextContent("1 regression model selected");

    await user.click(screen.getByRole("checkbox", { name: "Compare preco v1" }));
    const comparison = screen.getByRole("region", { name: "Comparison" });
    const rmse = within(comparison).getByRole("row", { name: /CV RMSE/ });
    expect(within(rmse).getAllByRole("cell")[1]).toHaveTextContent("1 (best)");
  });

  it("invites to train a model when there is none", () => {
    vi.mocked(useModels).mockReturnValue({
      isPending: false,
      isError: false,
      isFetching: false,
      data: [],
    } as never);
    renderWithClient(<ModelsView />);
    expect(screen.getByText("No models yet")).toBeVisible();
  });
});

describe("model page", () => {
  beforeEach(() => {
    vi.mocked(useModel).mockReturnValue({
      isPending: false,
      isError: false,
      data: model("m1"),
    } as never);
  });
  afterEach(() => vi.mocked(api.POST).mockReset());

  it("shows metrics with their direction and the columns used", () => {
    renderWithClient(<ModelView modelId="m1" />);
    expect(screen.getByRole("heading", { level: 1, name: "preco v1" })).toBeVisible();
    const metrics = screen.getByRole("region", { name: "Metrics" });
    expect(metrics).toHaveTextContent("CV RMSE");
    expect(metrics).toHaveTextContent("Lower is better");
    expect(screen.getByRole("list", { name: "Columns used" })).toHaveTextContent("Yes or no");
    expect(screen.getByRole("link", { name: "Open the training analysis" })).toHaveAttribute(
      "href",
      "/analyses/a1",
    );
  });

  it("sends the form values and shows the prediction", async () => {
    const user = userEvent.setup();
    vi.mocked(api.POST).mockResolvedValue({
      data: { prediction: 30, probabilities: [], warnings: ["cor: the model never saw 'roxo'."] },
      response: new Response(null, { status: 200 }),
    } as never);
    renderWithClient(<ModelView modelId="m1" />);

    const form = screen.getByRole("form", { name: "Predict one row" });
    await user.type(within(form).getByLabelText("quantidade"), "3");
    await user.type(within(form).getByLabelText("cor"), "roxo");
    await user.selectOptions(within(form).getByLabelText("promo"), "true");
    await user.click(within(form).getByRole("button", { name: "Predict" }));

    expect(api.POST).toHaveBeenCalledWith("/api/v1/models/{model_id}/predict", {
      params: { path: { model_id: "m1" } },
      body: { values: { quantidade: "3", cor: "roxo", promo: true } },
    });
    const result = await within(form).findByRole("status");
    expect(result).toHaveTextContent("Predicted preco30");
    expect(result).toHaveTextContent("never saw 'roxo'");
  });

  it("lists the problems the server found", async () => {
    const user = userEvent.setup();
    vi.mocked(api.POST).mockResolvedValue({
      error: {
        error: {
          code: "invalid_input",
          message: "Some values do not match what the model expects.",
          details: { problems: ["quantidade: 'x' is not a number."] },
        },
      },
      response: new Response(null, { status: 422 }),
    } as never);
    renderWithClient(<ModelView modelId="m1" />);
    const form = screen.getByRole("form", { name: "Predict one row" });
    await user.type(within(form).getByLabelText("quantidade"), "x");
    await user.click(within(form).getByRole("button", { name: "Predict" }));
    expect(await within(form).findByRole("alert")).toHaveTextContent(
      "quantidade: 'x' is not a number.",
    );
  });

  it("predicts a file and offers the result for download", async () => {
    const user = userEvent.setup();
    URL.createObjectURL = vi.fn(() => "blob:predictions");
    URL.revokeObjectURL = vi.fn();
    const click = vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(() => {});
    vi.mocked(api.POST).mockResolvedValue({
      data: { rows: 2, warnings: [], file_name: "preco-v1-predictions.csv", csv: "a,b\n" },
      response: new Response(null, { status: 200 }),
    } as never);
    renderWithClient(<ModelView modelId="m1" />);

    const predictFile = screen.getByRole("button", { name: "Predict file" });
    expect(predictFile).toBeDisabled();
    await user.upload(
      screen.getByLabelText("CSV file to predict"),
      new File(["quantidade,cor,promo\n1,azul,yes\n"], "novos.csv", { type: "text/csv" }),
    );
    expect(screen.getByText("novos.csv")).toBeVisible();
    await user.click(predictFile);
    expect(await screen.findByText("Predicted 2 rows.")).toBeVisible();
    await user.click(screen.getByRole("button", { name: "Download predictions" }));
    await waitFor(() => expect(click).toHaveBeenCalled());
    click.mockRestore();
  });

  it("says when the model does not exist", () => {
    vi.mocked(useModel).mockReturnValue({
      isPending: false,
      isError: true,
      error: new ApiError(404, "model_not_found", "Model not found."),
    } as never);
    renderWithClient(<ModelView modelId="m9" />);
    expect(screen.getByText("Model not found")).toBeVisible();
  });
});
