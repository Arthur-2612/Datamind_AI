"use client";

/**
 * Área "Execution" do workspace: as etapas da análise escolhida no chat,
 * atualizadas ao vivo pelos eventos (SSE) e, se eles falharem, por polling.
 */
import { Workflow } from "lucide-react";
import Link from "next/link";

import { EmptyState } from "@/components/states/empty-state";
import { ErrorState } from "@/components/states/error-state";
import { LoadingState } from "@/components/states/loading-state";
import { isActive, useAnalysis } from "@/features/analyses/api";
import { LiveIndicator, plannerText } from "@/features/analyses/analysis-view";
import { useAnalysisEvents } from "@/features/analyses/events";
import {
  AGENT_LABEL,
  AnalysisStatusBadge,
  TaskStatusBadge,
  TYPE_LABEL,
} from "@/features/analyses/labels";

function Execution({ analysisId }: { analysisId: string }) {
  const stream = useAnalysisEvents(analysisId);
  const analysis = useAnalysis(analysisId, { poll: stream.state !== "live" });

  if (analysis.isPending) return <LoadingState label="Loading steps" rows={3} />;
  if (analysis.isError) {
    return (
      <ErrorState
        error={analysis.error}
        onRetry={() => analysis.refetch()}
        retrying={analysis.isFetching}
      />
    );
  }

  const data = analysis.data;
  const tasks = [...data.tasks].sort((a, b) => a.position - b.position);

  return (
    <div className="grid gap-4">
      <div className="grid gap-1.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <p className="font-medium text-fg">{TYPE_LABEL[data.analysis_type]}</p>
          <AnalysisStatusBadge status={data.status} />
        </div>
        <p className="text-sm text-fg-muted">
          {plannerText(data)}
          {isActive(data) ? (
            <>
              {" "}
              <LiveIndicator state={stream.state} />
            </>
          ) : null}
        </p>
      </div>

      {tasks.length === 0 ? (
        <p className="text-sm text-fg-muted">
          {isActive(data) ? "The plan is being prepared." : "This analysis has no steps."}
        </p>
      ) : (
        <ol className="grid gap-px overflow-hidden rounded-lg border border-border bg-border">
          {tasks.map((task, index) => (
            <li key={task.id} className="grid gap-1 bg-surface px-3 py-2.5">
              <div className="flex items-start justify-between gap-3">
                <span className="text-fg">
                  <span className="text-fg-muted tabular">{index + 1}. </span>
                  {task.title}
                </span>
                <TaskStatusBadge status={task.status} />
              </div>
              <span className="text-sm text-fg-muted">{AGENT_LABEL[task.agent] ?? task.agent}</span>
              {task.status === "failed" && task.error_message ? (
                <span className="text-sm text-danger">{task.error_message}</span>
              ) : null}
            </li>
          ))}
        </ol>
      )}

      <Link
        href={`/analyses/${data.id}`}
        className="text-sm text-primary underline-offset-4 hover:underline"
      >
        Open the full results
      </Link>
    </div>
  );
}

export function ExecutionPane({ analysisId }: { analysisId: string | null }) {
  if (!analysisId) {
    return (
      <EmptyState
        icon={Workflow}
        title="No analysis selected"
        description="Send a message and the steps of its analysis appear here as they run."
      />
    );
  }
  // key: trocar de análise recomeça o componente (e a conexão de eventos).
  return <Execution key={analysisId} analysisId={analysisId} />;
}
