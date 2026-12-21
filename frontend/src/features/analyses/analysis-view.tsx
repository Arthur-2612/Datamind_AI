"use client";

/**
 * Página de uma análise: o plano, o andamento de cada tarefa e os resultados.
 *
 * Enquanto a análise roda, os dados são buscados de novo a cada 2 segundos
 * (veja api.ts), então as tarefas mudam de "Waiting" para "Done" sozinhas.
 */
import { ArrowLeft, CircleAlert, Info, Sparkles, Square } from "lucide-react";
import Link from "next/link";

import { PageHeader } from "@/components/layout/page-header";
import { EmptyState } from "@/components/states/empty-state";
import { describeError, ErrorState } from "@/components/states/error-state";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { Spinner } from "@/components/ui/spinner";
import { toast } from "@/components/ui/toaster";
import { formatRelativeTime } from "@/lib/format";
import { ApiError } from "@/services/api-client";

import {
  isActive,
  useAnalysis,
  useCancelAnalysis,
  type AnalysisDetail,
  type AnalysisTask,
} from "./api";
import { useAnalysisEvents, type StreamState } from "./events";
import { AGENT_LABEL, AnalysisStatusBadge, TaskStatusBadge, TYPE_LABEL } from "./labels";
import { ReportView } from "./report-view";
import { ToolResultView } from "./tool-result";

/** Frase curta sobre quem montou o plano. */
export function plannerText(analysis: Pick<AnalysisDetail, "planner" | "llm_model">): string {
  if (analysis.planner === "ai")
    return `Plan written by ${analysis.llm_model ?? "the AI planner"}.`;
  if (analysis.planner === "template") return "Plan from the fixed template for this type.";
  return "The plan is being prepared.";
}

function Notice({ tone, children }: { tone: "info" | "danger"; children: React.ReactNode }) {
  const Icon = tone === "danger" ? CircleAlert : Info;
  return (
    <div
      role={tone === "danger" ? "alert" : undefined}
      className={
        tone === "danger"
          ? "flex items-start gap-3 rounded-lg border border-danger/40 bg-danger-subtle px-5 py-4"
          : "flex items-start gap-3 rounded-lg border border-border bg-surface-raised px-5 py-4"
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

function Interpretation({ task, model }: { task: AnalysisTask; model: string | null }) {
  if (task.interpretation) {
    return (
      <div className="grid gap-1 border-l-2 border-primary pl-4">
        <p className="flex items-center gap-1.5 text-sm text-fg-muted">
          <Sparkles aria-hidden className="size-3.5" />
          Interpretation by {model ?? "the AI"}
        </p>
        <p className="whitespace-pre-line text-fg">{task.interpretation}</p>
      </div>
    );
  }
  // Sem modelo configurado não há o que avisar: o topo da página já explica.
  if (model && task.status === "completed") {
    return (
      <p className="text-sm text-fg-muted">
        AI interpretation unavailable for this step. The numbers above are complete.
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
  return (
    <li className="grid gap-4 border-b border-border py-6 last:border-b-0">
      <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
        <h3 className="flex items-baseline gap-3 text-md font-semibold text-fg">
          <span className="text-sm text-fg-muted tabular">{index + 1}.</span>
          {task.title}
        </h3>
        <span className="flex items-center gap-3 text-sm text-fg-muted">
          {AGENT_LABEL[task.agent] ?? task.agent}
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
  const done = analysis.tasks.filter((t) => t.status !== "pending" && t.status !== "running");
  return (
    <div className="grid gap-3">
      {analysis.question ? (
        <p className="text-md text-fg">
          <span className="text-fg-muted">Question: </span>
          {analysis.question}
        </p>
      ) : null}
      <p className="text-fg-muted">
        {plannerText(analysis)}
        {analysis.tasks.length > 0
          ? ` ${done.length} of ${analysis.tasks.length} steps finished.`
          : null}
      </p>
      {analysis.plan_note ? <Notice tone="info">{analysis.plan_note}</Notice> : null}
      {/* llm_model só é gravado quando o modelo é usado; antes do fim ainda pode chegar. */}
      {!isActive(analysis) && analysis.planner && !analysis.llm_model ? (
        <Notice tone="info">
          No language model is configured, so the results have no written interpretation or summary.
        </Notice>
      ) : null}
      {analysis.status === "failed" ? (
        <Notice tone="danger">
          {analysis.error_message ?? "The analysis stopped with an error."}
        </Notice>
      ) : null}
      {analysis.status === "cancelled" ? (
        <Notice tone="info">
          The analysis was cancelled. Steps that finished before keep their results.
        </Notice>
      ) : null}
    </div>
  );
}

function CancelButton({ analysisId }: { analysisId: string }) {
  const cancel = useCancelAnalysis(analysisId);
  async function onCancel() {
    try {
      await cancel.mutateAsync();
      toast.success("Cancellation requested", {
        description: "The step that is running now finishes first.",
      });
    } catch (error) {
      toast.error("The analysis could not be cancelled", { description: describeError(error) });
    }
  }
  return (
    <Button variant="secondary" onClick={onCancel} disabled={cancel.isPending}>
      {cancel.isPending ? <Spinner /> : <Square aria-hidden />}
      Cancel analysis
    </Button>
  );
}

/** Diz como a página está se atualizando enquanto a análise roda. */
export function LiveIndicator({ state }: { state: StreamState }) {
  if (state === "live") {
    return (
      <span className="inline-flex items-center gap-1.5">
        <span aria-hidden className="size-2 rounded-full bg-success" />
        Live updates
      </span>
    );
  }
  if (state === "fallback") return <span>Checking for updates every 2 seconds</span>;
  if (state === "connecting") return <span>Connecting to live updates…</span>;
  return null;
}

export function AnalysisView({ analysisId }: { analysisId: string }) {
  const stream = useAnalysisEvents(analysisId);
  // Com os eventos ao vivo funcionando, não precisa consultar a cada 2 s.
  const analysis = useAnalysis(analysisId, { poll: stream.state !== "live" });

  if (analysis.isPending) {
    return (
      <div role="status" aria-label="Loading analysis" className="grid gap-4">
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
        title="Analysis not found"
        description="It may belong to a deleted dataset, or the link is wrong."
        action={
          <Button asChild variant="secondary">
            <Link href="/analyses">All analyses</Link>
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

  return (
    <div className="grid gap-8">
      <div className="grid gap-3">
        <Link
          href={`/datasets/${data.dataset_id}`}
          className="inline-flex items-center gap-1.5 text-sm text-fg-muted hover:text-fg"
        >
          <ArrowLeft aria-hidden className="size-4" />
          {data.dataset_name}
        </Link>
        <PageHeader
          title={TYPE_LABEL[data.analysis_type]}
          description={
            <span className="flex flex-wrap items-center gap-x-3 gap-y-1">
              <AnalysisStatusBadge status={data.status} />
              <span>
                {data.project_name}, started {formatRelativeTime(data.created_at)}
              </span>
              {active ? <LiveIndicator state={stream.state} /> : null}
            </span>
          }
          actions={active ? <CancelButton analysisId={data.id} /> : null}
        />
      </div>

      <AnalysisSummary analysis={data} />

      {data.report ? <ReportView report={data.report} model={data.llm_model} /> : null}

      {tasks.length === 0 ? (
        active ? (
          <div
            role="status"
            className="flex items-center gap-3 rounded-lg border border-border px-5 py-4"
          >
            <Spinner />
            <p className="text-fg">Preparing the plan. This page updates by itself.</p>
          </div>
        ) : null
      ) : (
        <section aria-labelledby="steps-heading" className="grid gap-2">
          <h2 id="steps-heading" className="text-lg font-semibold text-fg">
            Steps
          </h2>
          <ol>
            {tasks.map((task, index) => (
              <TaskItem key={task.id} task={task} index={index} model={data.llm_model} />
            ))}
          </ol>
        </section>
      )}
    </div>
  );
}
