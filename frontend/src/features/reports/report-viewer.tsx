"use client";

/**
 * Página de um relatório (ADR-0018): o resumo conferido, os destaques e os
 * resultados de cada passo, com download do PDF e de cada tabela em CSV.
 *
 * O relatório é a própria análise concluída: tudo aqui vem dos mesmos dados
 * da página da análise, só organizado como um documento para ler e baixar.
 */
import { ArrowLeft, FileText, ListChecks } from "lucide-react";
import Link from "next/link";

import { SectionHeading } from "@/components/layout/section-heading";
import { PageHeader } from "@/components/layout/page-header";
import { EmptyState } from "@/components/states/empty-state";
import { ErrorState } from "@/components/states/error-state";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { isActive, useAnalysis } from "@/features/analyses/api";
import { Interpretation } from "@/features/analyses/analysis-view";
import { AGENT_LABEL, REPORT_TITLE } from "@/features/analyses/labels";
import { ReportView } from "@/features/analyses/report-view";
import { ToolResultView } from "@/features/analyses/tool-result";
import { ApiError } from "@/services/api-client";

import { DownloadButton } from "./download-button";
import { useI18n } from "@/i18n";

function BackLink() {
  const { t } = useI18n();
  return (
    <Link
      href="/reports"
      className="inline-flex items-center gap-1.5 text-sm text-fg-muted hover:text-fg"
    >
      <ArrowLeft aria-hidden className="size-4" />
      {t("Reports")}
    </Link>
  );
}

export function ReportViewer({ analysisId }: { analysisId: string }) {
  const { t, tx, fmt } = useI18n();
  const analysis = useAnalysis(analysisId);

  if (analysis.isPending) {
    return (
      <div role="status" aria-label={t("Loading report")} className="grid gap-4">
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
        icon={FileText}
        headingLevel={1}
        title={t("Report not found")}
        description={t("It may belong to a deleted dataset, or the link is wrong.")}
        action={
          <Button asChild variant="secondary">
            <Link href="/reports">{t("All reports")}</Link>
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
  if (data.status !== "completed" || !data.report) {
    return (
      <div className="grid gap-6">
        <BackLink />
        <EmptyState
          icon={FileText}
          title={t("No report yet")}
          description={
            isActive(data)
              ? t("This analysis is still running. Its report appears here when it finishes.")
              : t("This analysis did not finish, so it has no report.")
          }
          action={
            <Button asChild variant="secondary">
              <Link href={`/analyses/${data.id}`}>{t("Open analysis")}</Link>
            </Button>
          }
        />
      </div>
    );
  }

  const steps = [...data.tasks]
    .sort((a, b) => a.position - b.position)
    .filter((task) => task.status === "completed" && task.result);

  return (
    <article className="grid gap-10">
      <div className="grid gap-3">
        <BackLink />
        <PageHeader
          title={t(REPORT_TITLE[data.analysis_type])}
          description={t("{dataset} in {project}, finished {date}", {
            dataset: data.dataset_name,
            project: data.project_name,
            date: fmt.formatDate(data.finished_at ?? data.created_at),
          })}
          actions={
            <>
              <Button asChild variant="secondary" size="sm">
                <Link href={`/analyses/${data.id}`}>{t("Open analysis")}</Link>
              </Button>
              <DownloadButton
                file={{ analysisId: data.id, format: "pdf" }}
                label={t("Download PDF")}
                variant="primary"
              />
            </>
          }
        />
        {data.question ? (
          <p className="max-w-[70ch] border-l-2 border-border pl-4 text-fg-muted">
            {data.question}
          </p>
        ) : null}
      </div>

      <ReportView report={data.report} model={data.llm_model} />

      {steps.length > 0 ? (
        <section aria-labelledby="steps-heading" className="grid gap-8">
          <SectionHeading id="steps-heading" icon={ListChecks}>
            {t("Results by step")}
          </SectionHeading>
          {steps.map((task) => (
            <section
              key={task.id}
              aria-labelledby={`step-${task.key}`}
              className="grid gap-4 border-t border-border pt-6"
            >
              <div className="grid gap-0.5">
                <h3 id={`step-${task.key}`} className="text-md font-semibold text-fg">
                  {task.title}
                </h3>
                <p className="text-sm text-fg-muted">{tx(AGENT_LABEL[task.agent] ?? task.agent)}</p>
              </div>
              <Interpretation task={task} model={data.llm_model} />
              <ToolResultView
                result={task.result!}
                tableAction={(index, title) => (
                  <DownloadButton
                    file={{ analysisId: data.id, format: "csv", task: task.key, table: index }}
                    label={t("CSV")}
                    accessibleLabel={t("CSV download of {title}", { title })}
                    variant="ghost"
                  />
                )}
              />
            </section>
          ))}
        </section>
      ) : null}
    </article>
  );
}
