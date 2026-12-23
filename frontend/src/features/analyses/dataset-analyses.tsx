"use client";

import { ErrorState } from "@/components/states/error-state";
import { LoadingState } from "@/components/states/loading-state";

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
