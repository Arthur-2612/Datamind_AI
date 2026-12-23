"use client";

/**
 * Área "Dataset" do workspace: o que o servidor já sabe sobre o dataset
 * escolhido (linhas, colunas e tipos do perfil), para escrever a pergunta.
 */
import { Database } from "lucide-react";
import Link from "next/link";

import { EmptyState } from "@/components/states/empty-state";
import { ErrorState } from "@/components/states/error-state";
import { LoadingState } from "@/components/states/loading-state";
import { Badge } from "@/components/ui/badge";
import { useDataset } from "@/features/datasets/api";
import { KIND_LABEL } from "@/features/datasets/column-profiles";
import { useI18n } from "@/i18n";

function DatasetContext({ datasetId }: { datasetId: string }) {
  const { t, fmt } = useI18n();
  const dataset = useDataset(datasetId);

  if (dataset.isPending) return <LoadingState label={t("Loading dataset")} rows={3} />;
  if (dataset.isError) {
    return (
      <ErrorState
        error={dataset.error}
        onRetry={() => dataset.refetch()}
        retrying={dataset.isFetching}
      />
    );
  }

  const data = dataset.data;
  const profile = data.profile;

  return (
    <div className="grid gap-4">
      <div className="grid gap-1">
        <p className="truncate font-medium text-fg" title={data.original_filename}>
          {data.original_filename}
        </p>
        <Link
          href={`/datasets/${data.id}`}
          className="text-sm text-primary underline-offset-4 hover:underline"
        >
          {t("Open the dataset profile")}
        </Link>
      </div>

      {profile ? (
        <>
          <dl className="grid grid-cols-2 gap-x-4 gap-y-3">
            {(
              [
                [t("Rows"), profile.row_count],
                [t("Columns"), profile.column_count],
                [t("Empty cells"), profile.missing_cells],
                [t("Repeated rows"), profile.duplicate_rows],
              ] as const
            ).map(([label, value]) => (
              <div key={label} className="grid gap-0.5">
                <dt className="text-sm text-fg-muted">{label}</dt>
                <dd className="type-display text-md font-semibold text-fg tabular">
                  {fmt.formatInteger(Number(value))}
                </dd>
              </div>
            ))}
          </dl>
          <ul
            aria-label={t("Columns")}
            className="grid divide-y divide-border border-y border-border"
          >
            {profile.columns.map((column) => (
              <li key={column.name} className="flex items-center justify-between gap-3 py-2">
                <span className="truncate text-fg" title={column.name}>
                  {column.name}
                </span>
                <span className="flex shrink-0 items-center gap-2 text-sm text-fg-muted tabular">
                  {column.missing > 0
                    ? t("{percent} empty", { percent: fmt.formatPercent(column.missing_pct) })
                    : null}
                  <Badge>{t(KIND_LABEL[column.kind])}</Badge>
                </span>
              </li>
            ))}
          </ul>
        </>
      ) : (
        <p className="text-sm text-fg-muted">{t("This dataset has no profile yet.")}</p>
      )}
    </div>
  );
}

export function ContextPane({ datasetId }: { datasetId: string | null }) {
  const { t } = useI18n();
  if (!datasetId) {
    return (
      <EmptyState
        icon={Database}
        title={t("No dataset chosen")}
        description={t(
          "Pick a dataset in the message box to see its rows, columns and types here.",
        )}
      />
    );
  }
  return <DatasetContext datasetId={datasetId} />;
}
