"use client";

/**
 * Área "Execution" do workspace: a linha do tempo e o plano da análise
 * escolhida no chat, atualizados ao vivo pelos eventos (SSE) e, se eles
 * falharem, por polling.
 */
import { Workflow } from "lucide-react";
import Link from "next/link";

import { EmptyState } from "@/components/states/empty-state";
import { ErrorState } from "@/components/states/error-state";
import { LoadingState } from "@/components/states/loading-state";
import { isActive, useAnalysis } from "@/features/analyses/api";
import { LiveIndicator, plannerText } from "@/features/analyses/analysis-view";
import { useAnalysisEvents } from "@/features/analyses/events";
import { AnalysisPlan } from "@/features/analyses/analysis-plan";
import { ExecutionTimeline } from "@/features/analyses/execution-timeline";
import { AnalysisStatusBadge, TYPE_LABEL } from "@/features/analyses/labels";
import { useI18n } from "@/i18n";

function Execution({ analysisId }: { analysisId: string }) {
  const { t } = useI18n();
  const stream = useAnalysisEvents(analysisId);
  const analysis = useAnalysis(analysisId, { poll: stream.state !== "live" });

  if (analysis.isPending) return <LoadingState label={t("Loading steps")} rows={3} />;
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
          <p className="font-medium text-fg">{t(TYPE_LABEL[data.analysis_type])}</p>
          <AnalysisStatusBadge status={data.status} />
        </div>
        <p className="text-sm text-fg-muted">
          {plannerText(data, t)}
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
          {isActive(data) ? t("The plan is being prepared.") : t("This analysis has no steps.")}
        </p>
      ) : (
        <>
          <ExecutionTimeline tasks={tasks} events={stream.events} />
          <div className="grid gap-2">
            <h3 className="text-sm font-medium text-fg">{t("Plan")}</h3>
            <AnalysisPlan tasks={tasks} />
          </div>
        </>
      )}

      <Link
        href={`/analyses/${data.id}`}
        className="text-sm text-primary underline-offset-4 hover:underline"
      >
        {t("Open the full results")}
      </Link>
    </div>
  );
}

export function ExecutionPane({ analysisId }: { analysisId: string | null }) {
  const { t } = useI18n();
  if (!analysisId) {
    return (
      <EmptyState
        icon={Workflow}
        title={t("No analysis selected")}
        description={t("Send a message and the steps of its analysis appear here as they run.")}
      />
    );
  }
  // key: trocar de análise recomeça o componente (e a conexão de eventos).
  return <Execution key={analysisId} analysisId={analysisId} />;
}
