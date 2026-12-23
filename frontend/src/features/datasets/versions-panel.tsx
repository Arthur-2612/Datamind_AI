"use client";

/**
 * Aba "Versions": cada versão do dataset, da mais nova para a mais antiga,
 * com a receita aplicada e o que cada passo mudou (números do servidor).
 */
import { CircleAlert, Sparkles } from "lucide-react";
import { useState } from "react";

import { EmptyState } from "@/components/states/empty-state";
import { ErrorState } from "@/components/states/error-state";
import { LoadingState } from "@/components/states/loading-state";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Spinner } from "@/components/ui/spinner";

import { currentVersion, useDatasetVersions, type DatasetVersion } from "./api";
import { describeChanges, describeStep, readyVersions } from "./cleaning";
import { CleaningEditor } from "./cleaning-editor";
import { useI18n } from "@/i18n";

export function VersionsPanel({ datasetId }: { datasetId: string }) {
  const { t } = useI18n();
  const versions = useDatasetVersions(datasetId);
  const [editing, setEditing] = useState(false);

  if (versions.isPending) return <LoadingState label={t("Loading versions")} rows={3} />;
  if (versions.isError) {
    return (
      <ErrorState
        error={versions.error}
        onRetry={() => versions.refetch()}
        retrying={versions.isFetching}
      />
    );
  }
  const items = versions.data;
  if (items.length === 0) {
    return (
      <EmptyState title={t("No versions yet")} description={t("The file is still being read.")} />
    );
  }

  const current = currentVersion(items);
  const running = items.some((v) => v.status === "processing");
  const nextNumber = Math.max(...items.map((v) => v.version_number)) + 1;

  return (
    <div className="grid gap-5">
      {editing ? (
        <CleaningEditor
          datasetId={datasetId}
          versions={readyVersions(items)}
          nextNumber={nextNumber}
          onClose={() => setEditing(false)}
        />
      ) : (
        <div className="flex flex-wrap items-center gap-3">
          <Button onClick={() => setEditing(true)} disabled={running}>
            <Sparkles aria-hidden />
            {t("Clean data")}
          </Button>
          <p className="text-sm text-fg-muted">
            {running
              ? t("A cleaning is running. You can start another when it finishes.")
              : t("Cleaning creates a new version; earlier versions stay available.")}
          </p>
        </div>
      )}
      <ol
        aria-label={t("Dataset versions")}
        className="divide-y divide-border rounded-xl border border-border bg-surface"
      >
        {items.map((version) => (
          <VersionItem key={version.id} version={version} current={version.id === current?.id} />
        ))}
      </ol>
    </div>
  );
}

function VersionItem({ version, current }: { version: DatasetVersion; current: boolean }) {
  const { t, fmt } = useI18n();
  return (
    <li className="grid gap-2 px-4 py-3">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
        <h3 className="font-medium text-fg">
          {t("Version")} {version.version_number}
        </h3>
        {current ? <Badge tone="info">{t("Current")}</Badge> : null}
        {version.status === "processing" ? (
          <Badge tone="neutral">
            <Spinner />
            {t("Cleaning")}
          </Badge>
        ) : null}
        {version.status === "failed" ? <Badge tone="danger">{t("Failed")}</Badge> : null}
        <span className="text-sm text-fg-muted">
          {version.base_version === null
            ? t("From the uploaded file")
            : t("Cleaned from version {base_version}", { base_version: version.base_version })}
          , {fmt.formatRelativeTime(version.created_at)}
        </span>
      </div>
      {version.row_count !== null && version.column_count !== null ? (
        <p className="text-sm text-fg-muted tabular">
          {fmt.formatInteger(version.row_count)} {t("rows,")}{" "}
          {fmt.formatInteger(version.column_count)} {t("columns")}
        </p>
      ) : null}
      {version.status === "failed" ? (
        <p className="flex items-start gap-2 text-sm text-danger">
          <CircleAlert aria-hidden className="mt-0.5 size-4 shrink-0" />
          {version.error_message ?? t("No reason was recorded.")}
        </p>
      ) : null}
      {version.operations.length > 0 ? (
        <ol className="grid list-decimal gap-1 pl-5 text-sm">
          {version.operations.map((step, i) => {
            const result = version.results[i];
            return (
              <li key={i} className="text-fg">
                {describeStep(step, { t, fmt })}
                {result ? (
                  <span className="text-fg-muted">
                    : {describeChanges(result.changes, { t, fmt })}
                  </span>
                ) : null}
              </li>
            );
          })}
        </ol>
      ) : null}
    </li>
  );
}
