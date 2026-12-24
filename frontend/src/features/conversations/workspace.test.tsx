import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { useAnalysis, type AnalysisDetail } from "@/features/analyses/api";
import { useDataset, useDatasets, type Dataset, type DatasetDetail } from "@/features/datasets/api";
import { LocaleProvider } from "@/i18n";
import type { Locale } from "@/i18n/locale";
import { useMediaQuery } from "@/lib/use-media-query";

import {
  useConversation,
  useConversations,
  useCreateConversation,
  useSendMessage,
  type ConversationDetail,
} from "./api";
import { WorkspaceView } from "./workspace-view";

// A tela usa vários hooks de dados; aqui cada um devolve dados prontos.
vi.mock("./api", async (importOriginal) => ({
  ...(await importOriginal<typeof import("./api")>()),
  useConversations: vi.fn(),
  useConversation: vi.fn(),
  useCreateConversation: vi.fn(),
  useSendMessage: vi.fn(),
}));
vi.mock("@/features/projects/api", () => ({
  useProject: () => ({ isPending: false, isError: false, data: { id: "p1", name: "Vendas" } }),
}));
vi.mock("@/features/datasets/api", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/features/datasets/api")>()),
  useDatasets: vi.fn(),
  useDataset: vi.fn(),
}));
vi.mock("@/features/analyses/api", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/features/analyses/api")>()),
  useAnalysis: vi.fn(),
}));
vi.mock("@/features/analyses/events", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/features/analyses/events")>()),
  useAnalysisEvents: () => ({ events: [], state: "live" }),
}));
vi.mock("@/features/system/capabilities", () => ({
  useCapabilities: () => ({ isSuccess: true, data: { llm_configured: false } }),
}));
vi.mock("@/lib/use-media-query", () => ({ useMediaQuery: vi.fn() }));

const NOW = new Date().toISOString();

function dataset(overrides: Partial<Dataset> = {}): Dataset {
  return {
    id: "d1",
    project_id: "p1",
    project_name: "Vendas",
    original_filename: "vendas.csv",
    file_format: "csv",
    file_size: 100,
    status: "ready",
    row_count: 120,
    column_count: 2,
    error_message: null,
    created_at: NOW,
    updated_at: NOW,
    ...overrides,
  };
}

const DETAIL: DatasetDetail = {
  ...dataset(),
  profile: {
    row_count: 120,
    column_count: 3,
    missing_cells: 4,
    duplicate_rows: 0,
    alerts: [],
    columns: [
      {
        name: "price",
        dtype: "float64",
        kind: "numeric",
        missing: 4,
        missing_pct: 3.3,
        unique: 90,
      },
      { name: "notes", dtype: "object", kind: "text", missing: 0, missing_pct: 0, unique: 120 },
      {
        name: "region",
        dtype: "object",
        kind: "categorical",
        missing: 0,
        missing_pct: 0,
        unique: 4,
      },
    ],
  },
};

function analysis(overrides: Partial<AnalysisDetail> = {}): AnalysisDetail {
  return {
    id: "a1",
    analysis_type: "exploratory",
    status: "completed",
    question: null,
    target_column: null,
    report: {
      highlights: [
        {
          task: "Summary statistics",
          agent: "data_analyst",
          facts: [{ label: "Mean of price", value: 42.5 }],
        },
      ],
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
    created_at: NOW,
    started_at: null,
    finished_at: null,
    tasks: [
      {
        id: "t1",
        key: "t1",
        position: 0,
        title: "Summary statistics",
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
      },
    ],
    ...overrides,
  };
}

const CONVERSATION: ConversationDetail = {
  id: "c1",
  project_id: "p1",
  title: "Average price by region",
  created_at: NOW,
  updated_at: NOW,
  messages: [
    {
      id: "m1",
      content: "Average price by region",
      dataset_id: "d1",
      analysis_id: "a1",
      created_at: NOW,
    },
  ],
};

const create = vi.fn();
const send = vi.fn();

function query<T>(data: T) {
  return { isPending: false, isError: false, data } as never;
}

function setup({
  datasets = [dataset()],
  conversations = [] as ConversationDetail[],
  wide = true,
  locale = "en" as Locale,
} = {}) {
  vi.mocked(useMediaQuery).mockReturnValue(wide);
  vi.mocked(useDatasets).mockReturnValue(query(datasets));
  vi.mocked(useDataset).mockReturnValue(query(DETAIL));
  vi.mocked(useConversations).mockReturnValue(query(conversations));
  vi.mocked(useConversation).mockImplementation((id) =>
    id
      ? query(conversations.find((c) => c.id === id) ?? { ...CONVERSATION, messages: [] })
      : ({ isPending: true } as never),
  );
  vi.mocked(useCreateConversation).mockReturnValue({
    mutateAsync: create,
    isPending: false,
    isError: false,
  } as never);
  vi.mocked(useSendMessage).mockReturnValue({
    mutateAsync: send,
    isPending: false,
    error: null,
  } as never);
  vi.mocked(useAnalysis).mockReturnValue(query(analysis()));
  render(
    <LocaleProvider initialLocale={locale}>
      <WorkspaceView projectId="p1" />
    </LocaleProvider>,
  );
}

beforeEach(() => {
  vi.clearAllMocks();
  create.mockResolvedValue({ ...CONVERSATION, messages: [] });
  send.mockResolvedValue({ ...CONVERSATION.messages[0] });
});

describe("workspace", () => {
  it("asks for a ready dataset before anything else", () => {
    setup({ datasets: [dataset({ status: "processing" })] });
    expect(screen.getByText("No dataset is ready yet")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Go to the project" })).toHaveAttribute(
      "href",
      "/projects/p1",
    );
    expect(screen.queryByRole("form", { name: "New message" })).not.toBeInTheDocument();
  });

  it("creates a conversation with the first message", async () => {
    const user = userEvent.setup();
    setup();
    expect(screen.getAllByText("Ask about a dataset").length).toBeGreaterThan(0);
    // Sem texto, não há o que enviar.
    expect(screen.getByRole("button", { name: "Run analysis" })).toBeDisabled();

    await user.type(screen.getByLabelText("Message"), "  Average price by region ");
    await user.click(screen.getByRole("button", { name: "Run analysis" }));

    expect(create).toHaveBeenCalledTimes(1);
    expect(send).toHaveBeenCalledWith({
      conversationId: "c1",
      body: {
        content: "Average price by region",
        dataset_id: "d1",
        analysis_type: "exploratory",
        target_column: null,
      },
    });
    expect(screen.getByLabelText("Message")).toHaveValue("");
  });

  it("sends with Ctrl + Enter in any language", async () => {
    // O nome da tecla não se traduz: em português o atalho também funciona.
    const user = userEvent.setup();
    setup({ locale: "pt" });
    await user.type(screen.getByLabelText("Mensagem"), "Receita por região");
    await user.keyboard("{Control>}{Enter}{/Control}");
    expect(send).toHaveBeenCalledTimes(1);
  });

  it("offers only predictable columns as a machine learning target", async () => {
    const user = userEvent.setup();
    setup();
    await user.selectOptions(screen.getByLabelText("Analysis"), "machine_learning");
    const target = screen.getByLabelText("Column to predict");
    const options = within(target)
      .getAllByRole("option")
      .map((o) => o.textContent);
    expect(options).toEqual(["None: find groups", "price", "region"]);
  });

  it("shows each message with the computed results of its analysis", () => {
    setup({ conversations: [CONVERSATION] });
    const messages = screen.getByRole("list", { name: "Messages" });
    expect(within(messages).getByText("Average price by region")).toBeInTheDocument();
    const reply = within(messages).getByRole("article");
    expect(within(reply).getByText("1 of 1 steps finished")).toBeInTheDocument();
    expect(within(reply).getByText("42.5")).toBeInTheDocument();
    expect(within(reply).getByRole("link", { name: "Open full analysis" })).toHaveAttribute(
      "href",
      "/analyses/a1",
    );
    // A última análise já aparece na área de execução, e o dataset no contexto.
    const execution = screen.getByRole("region", { name: "Execution" });
    const timeline = within(execution).getByRole("list", { name: "Timeline" });
    expect(within(timeline).getByText("Summary statistics")).toBeInTheDocument();
    expect(within(execution).getByRole("region", { name: "Plan diagram" })).toBeInTheDocument();
    const context = screen.getByRole("region", { name: "Dataset" });
    expect(within(context).getByText("120")).toBeInTheDocument();
    expect(within(context).getByText("3.3% empty")).toBeInTheDocument();
  });

  it("turns the areas into tabs on small screens", async () => {
    const user = userEvent.setup();
    setup({ conversations: [CONVERSATION], wide: false });
    expect(screen.getByRole("tab", { name: "Chat" })).toHaveAttribute("aria-selected", "true");

    await user.click(screen.getByRole("button", { name: "Show steps" }));

    expect(screen.getByRole("tab", { name: "Execution" })).toHaveAttribute("aria-selected", "true");
    expect(screen.getByText("Open the full results")).toBeInTheDocument();
  });
});
