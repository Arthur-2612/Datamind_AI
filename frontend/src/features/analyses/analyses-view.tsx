"use client";

import { ChartNoAxesColumn } from "lucide-react";
import Link from "next/link";

import { PageHeader } from "@/components/layout/page-header";
import { EmptyState } from "@/components/states/empty-state";
import { ErrorState } from "@/components/states/error-state";
import { LoadingState } from "@/components/states/loading-state";
import { Button } from "@/components/ui/button";

import { useAnalyses } from "./api";
import { AnalysisList } from "./analysis-list";
import { useI18n } from "@/i18n";

/** Seção de análises dentro da página de um dataset. */
export function DatasetAnalyses({ datasetId }: { datasetId: string }) {
  const { t } = useI18n();
  const analyses = useAnalyses(datasetId);

  if (analyses.isPending) return <LoadingState label={t("Loading analyses")} rows={2} />;
  if (analyses.isError) {
    return (
      <ErrorState
        error={analyses.error}
        onRetry={() => analyses.refetch()}
        retrying={analyses.isFetching}
      />
    );
  }
  if (analyses.data.length === 0) {
    return <p className="text-fg-muted">{t("No analyses of this dataset yet.")}</p>;
  }
  return <AnalysisList analyses={analyses.data} />;
}

export function AnalysesView() {
  const { t } = useI18n();
  const analyses = useAnalyses();

  let content: React.ReactNode;
  if (analyses.isPending) {
    content = <LoadingState label={t("Loading analyses")} rows={5} />;
  } else if (analyses.isError) {
    content = (
      <ErrorState
        error={analyses.error}
        onRetry={() => analyses.refetch()}
        retrying={analyses.isFetching}
      />
    );
  } else if (analyses.data.length === 0) {
    content = (
      <EmptyState
        icon={ChartNoAxesColumn}
        title={t("No analyses yet")}
        description={t(
          "Analyses start from a dataset. Open a dataset that is ready and choose Run analysis.",
        )}
        action={
          <Button asChild>
            <Link href="/datasets">{t("Go to datasets")}</Link>
          </Button>
        }
      />
    );
  } else {
    content = <AnalysisList analyses={analyses.data} showDataset />;
  }

  return (
    <div className="grid gap-8">
      <PageHeader
        title={t("Analyses")}
        description={t("The 50 most recent analyses of your datasets.")}
      />
      {content}
    </div>
  );
}
