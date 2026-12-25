"use client";

/**
 * Página de uma análise: o plano, o andamento de cada tarefa e os resultados.
 *
 * Enquanto a análise roda, os dados são buscados de novo a cada 2 segundos
 * (veja api.ts), então as tarefas mudam de "Waiting" para "Done" sozinhas.
 */
import { ArrowLeft, CircleAlert, Info, Sparkles, Square } from "lucide-react";
import Link from "next/link";
import { useState } from "react";

import { PageHeader } from "@/components/layout/page-header";
import { EmptyState } from "@/components/states/empty-state";
import { describeError, ErrorState } from "@/components/states/error-state";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { Spinner } from "@/components/ui/spinner";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { toast } from "@/components/ui/toaster";
import { useModels } from "@/features/models/api";
import { ApiError } from "@/services/api-client";

import {
  isActive,
  useAnalysis,
  useCancelAnalysis,
  type AnalysisDetail,
  type AnalysisTask,
} from "./api";
import { AnalysisPlan } from "./analysis-plan";
import { ChartView } from "./chart-view";
import { useAnalysisEvents, type AnalysisEvent, type StreamState } from "./events";
import { ExecutionTimeline } from "./execution-timeline";
import { headline } from "./headline";
import { stepUsageText, usageText } from "./llm-usage";
import { AGENT_LABEL, AnalysisStatusBadge, TaskStatusBadge, TYPE_LABEL } from "./labels";
import { ModelOutcome } from "./model-outcome";
import { modelResult } from "./model-result";
import { ReportView } from "./report-view";
import { AnomalyOutcome, RunProgress } from "./run-progress";
import { ToolResultView } from "./tool-result";
import { useI18n, type I18n, type MessageKey } from "@/i18n";

/** Frase curta sobre quem montou o plano. */
export function plannerText(
  analysis: Pick<AnalysisDetail, "planner" | "llm_model">,
  t: I18n["t"],
): string {
  if (analysis.planner === "ai") {
    return t("Plan written by {model}.", { model: analysis.llm_model ?? t("the AI planner") });
  }
  if (analysis.planner === "template") return t("Plan from the fixed template for this type.");
  return t("The plan is being prepared.");
}

function Notice({ tone, children }: { tone: "info" | "danger"; children: React.ReactNode }) {
  const Icon = tone === "danger" ? CircleAlert : Info;
  return (
    <div
      role={tone === "danger" ? "alert" : undefined}
      className={
        tone === "danger"
          ? "flex items-start gap-3 rounded-xl border border-danger/40 bg-danger-subtle px-5 py-4"
          : "flex items-start gap-3 rounded-xl bg-surface-raised px-5 py-4"
      }
    >
      <Icon
        aria-hidden
        className={`mt-0.5 size-4 shrink-0 ${tone === "danger" ? "text-danger" : "text-fg-muted"}`}
      />
      <div className="text-fg">{children}</div>
    </div>
  );
}

export function Interpretation({ task, model }: { task: AnalysisTask; model: string | null }) {
  const { t, fmt } = useI18n();
  if (task.interpretation) {
    return (
      <div className="grid gap-1.5 rounded-xl bg-surface px-5 py-4">
        <p className="flex flex-wrap items-center gap-x-1.5 text-sm text-fg-muted">
          <Sparkles aria-hidden className="size-3.5" />
          {t("Interpretation by")} {model ?? t("the AI")}
          {stepUsageText(task.llm_usage, { t, fmt }) ? (
            <span className="tabular">({stepUsageText(task.llm_usage, { t, fmt })})</span>
          ) : null}
        </p>
        <p className="whitespace-pre-line text-fg">{task.interpretation}</p>
      </div>
    );
  }
  // Sem modelo configurado não há o que avisar: o topo da página já explica.
  if (model && task.status === "completed") {
    return (
      <p className="text-sm text-fg-muted">
        {t("AI interpretation unavailable for this step. The numbers above are complete.")}
      </p>
    );
  }
  return null;
}

function TaskItem({
  task,
  index,
  model,
}: {
  task: AnalysisTask;
  index: number;
  model: string | null;
}) {
  const { tx } = useI18n();
  return (
    <li className="grid gap-4 border-b border-border py-6 last:border-b-0">
      <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
        <h3 className="flex items-baseline gap-3 text-md font-semibold text-fg">
          <span className="text-sm text-fg-muted tabular">{index + 1}.</span>
          {task.title}
        </h3>
        <span className="flex items-center gap-3 text-sm text-fg-muted">
          {tx(AGENT_LABEL[task.agent] ?? task.agent)}
          <TaskStatusBadge status={task.status} />
        </span>
      </div>
      {task.error_message ? (
        <p className={task.status === "failed" ? "text-danger" : "text-fg-muted"}>
          {task.error_message}
        </p>
      ) : null}
      {task.result ? <ToolResultView result={task.result} /> : null}
      <Interpretation task={task} model={model} />
    </li>
  );
}

function AnalysisSummary({ analysis }: { analysis: AnalysisDetail }) {
  const { t, fmt, locale } = useI18n();
  const done = analysis.tasks.filter((t) => t.status !== "pending" && t.status !== "running");
  return (
    <div className="grid gap-3">
      {analysis.question ? (
        <p className="text-md text-fg">
          <span className="text-fg-muted">{t("Question:")} </span>
          {analysis.question}
        </p>
      ) : null}
      <p className="text-fg-muted">
        {plannerText(analysis, t)}
        {analysis.tasks.length > 0
          ? " " +
            t("{done} of {tasks} steps finished.", {
              done: done.length,
              tasks: analysis.tasks.length,
            })
          : null}
      </p>
      {usageText(analysis.llm_usage, analysis.llm_budget_tokens, { t, fmt }) ? (
        <p className="text-sm text-fg-muted tabular">
          {usageText(analysis.llm_usage, analysis.llm_budget_tokens, { t, fmt })}
        </p>
      ) : null}
      {analysis.plan_note ? <Notice tone="info">{analysis.plan_note}</Notice> : null}
      {/* O texto da IA é escrito uma vez, no idioma do pedido (ADR-0022). */}
      {analysis.llm_model && analysis.language !== locale ? (
        <Notice tone="info">
          {analysis.language === "pt"
            ? t("The AI wrote this analysis in Portuguese, the language it was requested in.")
            : t("The AI wrote this analysis in English, the language it was requested in.")}
        </Notice>
      ) : null}
      {/* llm_model só é gravado quando o modelo é usado; antes do fim ainda pode chegar. */}
      {!isActive(analysis) && analysis.planner && !analysis.llm_model ? (
        <Notice tone="info">
          {t(
            "No language model is configured, so the results have no written interpretation or summary.",
          )}
        </Notice>
      ) : null}
      {analysis.status === "failed" ? (
        <Notice tone="danger">
          {analysis.error_message ?? t("The analysis stopped with an error.")}
        </Notice>
      ) : null}
      {analysis.status === "cancelled" ? (
        <Notice tone="info">
          {t("The analysis was cancelled. Steps that finished before keep their results.")}
        </Notice>
      ) : null}
    </div>
  );
}

function CancelButton({ analysisId }: { analysisId: string }) {
  const { t } = useI18n();
  const cancel = useCancelAnalysis(analysisId);
  async function onCancel() {
    try {
      await cancel.mutateAsync();
      toast.success(t("Cancellation requested"), {
        description: t("The step that is running now finishes first."),
      });
    } catch (error) {
      toast.error(t("The analysis could not be cancelled"), {
        description: describeError(error, t),
      });
    }
  }
  return (
    <Button variant="secondary" onClick={onCancel} disabled={cancel.isPending}>
      {cancel.isPending ? <Spinner /> : <Square aria-hidden />}
      {t("Cancel analysis")}
    </Button>
  );
}

/** Diz como a página está se atualizando enquanto a análise roda. */
export function LiveIndicator({ state }: { state: StreamState }) {
  const { t } = useI18n();
  if (state === "live") {
    return (
      <span className="inline-flex items-center gap-1.5">
        <span aria-hidden className="size-2 rounded-[1px] bg-success" />
        {t("Live updates")}
      </span>
    );
  }
  if (state === "fallback") return <span>{t("Checking for updates every 2 seconds")}</span>;
  if (state === "connecting") return <span>{t("Connecting to live updates…")}</span>;
  return null;
}

type ResultTab = "report" | "steps" | "charts" | "plan";

const TAB_LABEL = {
  report: "Report",
  steps: "Steps",
  charts: "Charts",
  plan: "Plan & timeline",
} satisfies Record<ResultTab, MessageKey>;

/**
 * Os resultados em abas. Só aparece a aba que tem conteúdo: sem relatório
 * (análise ainda rodando) ou sem gráficos, a aba correspondente não existe.
 */
function ResultTabs({
  analysis,
  tasks,
  events,
  eventsLoaded = false,
}: {
  analysis: AnalysisDetail;
  tasks: AnalysisTask[];
  events: AnalysisEvent[];
  eventsLoaded?: boolean;
}) {
  const { t } = useI18n();
  // A retenção apaga os eventos de análises antigas (ADR-0019). A linha do
  // tempo continua, montada com os horários gravados em cada passo.
  const eventsExpired = eventsLoaded && events.length === 0 && !isActive(analysis);
  // Enquanto a pessoa não escolhe uma aba, mostramos a primeira disponível:
  // quando o relatório fica pronto, ele passa a ser a aba inicial.
  const [chosen, setChosen] = useState<ResultTab | null>(null);
  const withCharts = tasks.filter((task) => (task.result?.charts ?? []).length > 0);
  const hasSteps = tasks.length > 0;
  const tabs: ResultTab[] = [
    ...(analysis.report ? (["report"] as const) : []),
    ...(hasSteps ? (["steps"] as const) : []),
    ...(withCharts.length > 0 ? (["charts"] as const) : []),
    ...(hasSteps ? (["plan"] as const) : []),
  ];
  if (tabs.length === 0) return null;
  const current = chosen && tabs.includes(chosen) ? chosen : tabs[0];

  return (
    <Tabs value={current} onValueChange={(value) => setChosen(value as ResultTab)}>
      <TabsList aria-label={t("Results")}>
        {tabs.map((tab) => (
          <TabsTrigger key={tab} value={tab}>
            {t(TAB_LABEL[tab])}
          </TabsTrigger>
        ))}
      </TabsList>

      {analysis.report ? (
        <TabsContent value="report" className="pt-6">
          <ReportView report={analysis.report} model={analysis.llm_model} />
        </TabsContent>
      ) : null}

      {hasSteps ? (
        <TabsContent value="steps">
          <h2 className="sr-only">{t("Steps")}</h2>
          <ol>
            {tasks.map((task, index) => (
              <TaskItem key={task.id} task={task} index={index} model={analysis.llm_model} />
            ))}
          </ol>
        </TabsContent>
      ) : null}

      {withCharts.length > 0 ? (
        <TabsContent value="charts" className="grid gap-10 pt-6">
          <ChartsTab tasks={withCharts} />
        </TabsContent>
      ) : null}

      {hasSteps ? (
        <TabsContent value="plan" className="grid gap-8 pt-6">
          <PlanTab tasks={tasks} events={events} eventsExpired={eventsExpired} />
        </TabsContent>
      ) : null}
    </Tabs>
  );
}

/** Os gráficos de cada passo, agrupados pelo título do passo. */
function ChartsTab({ tasks }: { tasks: AnalysisTask[] }) {
  return tasks.map((task) => (
    <section key={task.id} aria-label={task.title} className="grid gap-4">
      <h2 className="text-md font-semibold text-fg">{task.title}</h2>
      {(task.result?.charts ?? []).map((chart, index) => (
        <ChartView key={`${chart.title}-${index}`} chart={chart} />
      ))}
    </section>
  ));
}

/** O plano (quem depende de quem) e a linha do tempo (quando cada passo rodou). */
function PlanTab({
  tasks,
  events,
  eventsExpired,
}: {
  tasks: AnalysisTask[];
  events: AnalysisEvent[];
  eventsExpired: boolean;
}) {
  const { t } = useI18n();
  return (
    <>
      <section aria-labelledby="plan-heading" className="grid gap-3">
        <h2 id="plan-heading" className="text-md font-semibold text-fg">
          {t("Plan")}
        </h2>
        <p className="text-sm text-fg-muted">
          {t(
            "Lines connect each step to the steps it depends on. A step runs only after they succeed.",
          )}
        </p>
        <AnalysisPlan tasks={tasks} />
      </section>
      <section aria-labelledby="timeline-heading" className="grid gap-3">
        <h2 id="timeline-heading" className="text-md font-semibold text-fg">
          {t("Timeline")}
        </h2>
        {eventsExpired ? (
          <p className="text-sm text-fg-muted">
            {t(
              "The detailed event log of this analysis was removed after the retention period. Step times come from the saved results.",
            )}
          </p>
        ) : null}
        <ExecutionTimeline tasks={tasks} events={events} />
      </section>
    </>
  );
}

/** Leva ao modelo que esta análise salvou, para prever uma linha nova. */
function PredictLink({ analysis }: { analysis: AnalysisDetail }) {
  const { t } = useI18n();
  const models = useModels({ project_id: analysis.project_id, limit: 100 });
  const saved = models.data?.find((model) => model.analysis_id === analysis.id);
  if (!saved) return null;
  return (
    <Button asChild>
      <Link href={`/models/${saved.id}`}>{t("Predict one row")}</Link>
    </Button>
  );
}

/** O desenho do topo: a análise acontecendo ou, quando termina, o que ela achou. */
function Outcome({ analysis, tasks }: { analysis: AnalysisDetail; tasks: AnalysisTask[] }) {
  if (isActive(analysis)) return <RunProgress tasks={tasks} />;
  if (analysis.status !== "completed") return null;
  const trained = modelResult(analysis);
  if (trained) return <ModelOutcome result={trained} />;
  if (analysis.analysis_type === "anomaly_detection") return <AnomalyOutcome analysis={analysis} />;
  return null;
}

export function AnalysisView({ analysisId }: { analysisId: string }) {
  const i18n = useI18n();
  const { t, fmt } = i18n;
  const stream = useAnalysisEvents(analysisId);
  // Com os eventos ao vivo funcionando, não precisa consultar a cada 2 s.
  const analysis = useAnalysis(analysisId, { poll: stream.state !== "live" });

  if (analysis.isPending) {
    return (
      <div role="status" aria-label={t("Loading analysis")} className="grid gap-4">
        <Skeleton className="h-4 w-24" />
        <Skeleton className="h-8 w-72" />
        <Skeleton className="h-40" />
      </div>
    );
  }
  if (analysis.isError) {
    const missing = analysis.error instanceof ApiError && analysis.error.status === 404;
    return missing ? (
      <EmptyState
        headingLevel={1}
        title={t("Analysis not found")}
        description={t("It may belong to a deleted dataset, or the link is wrong.")}
        action={
          <Button asChild variant="secondary">
            <Link href="/analyses">{t("All analyses")}</Link>
          </Button>
        }
      />
    ) : (
      <ErrorState
        error={analysis.error}
        onRetry={() => analysis.refetch()}
        retrying={analysis.isFetching}
      />
    );
  }

  const data = analysis.data;
  const active = isActive(data);
  const tasks = [...data.tasks].sort((a, b) => a.position - b.position);
  const type = t(TYPE_LABEL[data.analysis_type]);
  const found = data.status === "completed" ? headline(data, i18n) : null;

  return (
    <div className="grid gap-10">
      <div className="grid gap-3">
        <Link
          href={`/datasets/${data.dataset_id}`}
          className="inline-flex items-center gap-1.5 text-sm text-fg-muted hover:text-fg"
        >
          <ArrowLeft aria-hidden className="size-4" />
          {data.dataset_name}
        </Link>
        <PageHeader
          title={found ?? type}
          description={
            <span className="flex flex-wrap items-center gap-x-3 gap-y-1">
              <AnalysisStatusBadge status={data.status} />
              <span>
                {found ? `${type}, ` : null}
                {data.project_name}
                {t(", version")} {data.dataset_version_number} {t("of the data, started")}{" "}
                {fmt.formatRelativeTime(data.created_at)}
              </span>
              {active ? <LiveIndicator state={stream.state} /> : null}
            </span>
          }
          actions={
            active ? (
              <CancelButton analysisId={data.id} />
            ) : data.status === "completed" && data.report ? (
              <>
                <Button asChild variant="secondary">
                  <Link href={`/reports/${data.id}`}>{t("Open report")}</Link>
                </Button>
                {data.analysis_type === "machine_learning" ? <PredictLink analysis={data} /> : null}
              </>
            ) : null
          }
        />
      </div>

      {tasks.length > 0 ? <Outcome analysis={data} tasks={tasks} /> : null}

      <AnalysisSummary analysis={data} />

      {tasks.length === 0 && active ? (
        <div role="status" className="flex items-center gap-3 rounded-xl bg-surface px-5 py-4">
          <Spinner />
          <p className="text-fg">{t("Preparing the plan. This page updates by itself.")}</p>
        </div>
      ) : (
        <ResultTabs
          analysis={data}
          tasks={tasks}
          events={stream.events}
          eventsLoaded={stream.state === "closed"}
        />
      )}
    </div>
  );
}
