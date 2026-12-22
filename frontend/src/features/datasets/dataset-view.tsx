"use client";

import { ArrowLeft, CircleAlert, CircleCheck, Trash2, TriangleAlert } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";

import { PageHeader } from "@/components/layout/page-header";
import { ConfirmationDialog } from "@/components/states/confirmation-dialog";
import { EmptyState } from "@/components/states/empty-state";
import { describeError, ErrorState } from "@/components/states/error-state";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { Spinner } from "@/components/ui/spinner";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { toast } from "@/components/ui/toaster";
import { formatBytes, formatInteger, formatRelativeTime } from "@/lib/format";
import { DatasetAnalyses } from "@/features/analyses/analyses-view";
import { StartAnalysis } from "@/features/analyses/start-analysis";
import { ApiError } from "@/services/api-client";

import {
  currentVersion,
  isPending,
  useDataset,
  useDatasetVersions,
  useDeleteDataset,
  type DatasetDetail,
  type DatasetProfile,
  type QualityAlert,
} from "./api";
import { readyVersions } from "./cleaning";
import { ColumnProfiles } from "./column-profiles";
import { DatasetStatusBadge } from "./dataset-list";
import { RowsTab } from "./preview-table";
import { VersionsPanel } from "./versions-panel";

function Summary({ profile, version }: { profile: DatasetProfile; version?: number }) {
  const items = [
    // O dataset mostra sempre a versão atual (ADR-0020).
    ...(version ? ([["Version", formatInteger(version)]] as const) : []),
    ["Rows", formatInteger(profile.row_count)],
    ["Columns", formatInteger(profile.column_count)],
    ["Empty cells", formatInteger(profile.missing_cells)],
    ["Repeated rows", formatInteger(profile.duplicate_rows)],
  ] as const;
  return (
    <dl className="flex flex-wrap gap-x-10 gap-y-3">
      {items.map(([label, value]) => (
        <div key={label} className="grid gap-0.5">
          <dt className="text-sm text-fg-muted">{label}</dt>
          <dd className="text-lg font-semibold text-fg tabular">{value}</dd>
        </div>
      ))}
    </dl>
  );
}

function QualityAlerts({ alerts }: { alerts: QualityAlert[] }) {
  if (alerts.length === 0) {
    return (
      <p className="flex items-center gap-2 text-fg-muted">
        <CircleCheck aria-hidden className="size-4 text-success" />
        The automatic checks found no empty columns, constant columns, identifiers or repeated rows.
      </p>
    );
  }
  return (
    <ul className="divide-y divide-border rounded-lg border border-border">
      {alerts.map((alert, i) => (
        <li key={i} className="flex items-start gap-3 px-4 py-3">
          <TriangleAlert aria-hidden className="mt-0.5 size-4 shrink-0 text-warning" />
          <div className="grid gap-0.5">
            <span className="font-medium text-fg">{alert.column ?? "Whole dataset"}</span>
            <span className="text-fg-muted">{alert.message}</span>
          </div>
        </li>
      ))}
    </ul>
  );
}

function DatasetBody({ dataset }: { dataset: DatasetDetail }) {
  const versions = useDatasetVersions(dataset.id, dataset.status === "ready");
  const ready = readyVersions(versions.data ?? []);
  const current = currentVersion(versions.data ?? []);

  if (isPending(dataset)) {
    return (
      <div
        role="status"
        className="flex items-center gap-3 rounded-lg border border-border px-5 py-4"
      >
        <Spinner />
        <p className="text-fg">
          Reading the file and describing each column. This page updates by itself.
        </p>
      </div>
    );
  }
  if (dataset.status === "failed" || !dataset.profile) {
    return (
      <div
        role="alert"
        className="flex items-start gap-3 rounded-lg border border-danger/40 bg-danger-subtle px-5 py-4"
      >
        <CircleAlert aria-hidden className="mt-0.5 size-4 shrink-0 text-danger" />
        <div className="grid gap-1">
          <p className="font-medium text-fg">This file could not be read</p>
          <p className="text-fg-muted">
            {dataset.error_message ?? "No reason was recorded."} Fix the file and upload it again.
          </p>
        </div>
      </div>
    );
  }

  const { profile } = dataset;
  return (
    <div className="grid gap-8">
      <Summary profile={profile} version={current?.version_number} />
      <section aria-labelledby="analyses-heading" className="grid gap-4">
        <h2 id="analyses-heading" className="text-lg font-semibold text-fg">
          Analyses
        </h2>
        <StartAnalysis datasetId={dataset.id} columns={profile.columns} versions={ready} />
        <DatasetAnalyses datasetId={dataset.id} />
      </section>
      <Tabs defaultValue="columns">
        <TabsList>
          <TabsTrigger value="columns">Columns</TabsTrigger>
          <TabsTrigger value="rows">Rows</TabsTrigger>
          <TabsTrigger value="versions">
            Versions
            {ready.length > 1 ? (
              <span className="rounded-sm bg-surface-raised px-1.5 text-xs text-fg-muted tabular">
                {ready.length}
              </span>
            ) : null}
          </TabsTrigger>
          <TabsTrigger value="quality">
            Quality
            {profile.alerts.length > 0 ? (
              <span className="rounded-sm bg-warning-subtle px-1.5 text-xs text-warning tabular">
                {profile.alerts.length}
              </span>
            ) : null}
          </TabsTrigger>
        </TabsList>
        <TabsContent value="columns">
          <ColumnProfiles columns={profile.columns} rowCount={profile.row_count} />
        </TabsContent>
        <TabsContent value="rows">
          <RowsTab datasetId={dataset.id} currentProfile={profile} versions={ready} />
        </TabsContent>
        <TabsContent value="versions">
          <VersionsPanel datasetId={dataset.id} />
        </TabsContent>
        <TabsContent value="quality">
          <QualityAlerts alerts={profile.alerts} />
        </TabsContent>
      </Tabs>
    </div>
  );
}

export function DatasetView({ datasetId }: { datasetId: string }) {
  const router = useRouter();
  const dataset = useDataset(datasetId);
  const remove = useDeleteDataset();
  const [deleting, setDeleting] = useState(false);

  if (dataset.isPending) {
    return (
      <div role="status" aria-label="Loading dataset" className="grid gap-4">
        <Skeleton className="h-4 w-24" />
        <Skeleton className="h-8 w-72" />
        <Skeleton className="h-40" />
      </div>
    );
  }
  if (dataset.isError) {
    const missing = dataset.error instanceof ApiError && dataset.error.status === 404;
    return missing ? (
      <EmptyState
        headingLevel={1}
        title="Dataset not found"
        description="It may have been deleted, or the link is wrong."
        action={
          <Button asChild variant="secondary">
            <Link href="/datasets">All datasets</Link>
          </Button>
        }
      />
    ) : (
      <ErrorState
        error={dataset.error}
        onRetry={() => dataset.refetch()}
        retrying={dataset.isFetching}
      />
    );
  }

  const data = dataset.data;

  async function confirmDelete() {
    try {
      await remove.mutateAsync(data.id);
      toast.success("Dataset deleted");
      router.push(`/projects/${data.project_id}`);
    } catch (error) {
      toast.error("The dataset could not be deleted", { description: describeError(error) });
      throw error;
    }
  }

  return (
    <div className="grid gap-8">
      <div className="grid gap-3">
        <Link
          href={`/projects/${data.project_id}`}
          className="inline-flex items-center gap-1.5 text-sm text-fg-muted hover:text-fg"
        >
          <ArrowLeft aria-hidden className="size-4" />
          {data.project_name}
        </Link>
        <PageHeader
          title={data.original_filename}
          description={
            <span className="flex flex-wrap items-center gap-x-3 gap-y-1">
              <DatasetStatusBadge status={data.status} />
              <span>
                {data.file_format.toUpperCase()}, {formatBytes(data.file_size)}, uploaded{" "}
                {formatRelativeTime(data.created_at)}
              </span>
            </span>
          }
          actions={
            <Button variant="secondary" onClick={() => setDeleting(true)}>
              <Trash2 aria-hidden />
              Delete
            </Button>
          }
        />
      </div>
      <DatasetBody dataset={data} />
      <ConfirmationDialog
        open={deleting}
        onOpenChange={setDeleting}
        title={`Delete ${data.original_filename}?`}
        description="The dataset will no longer be available in this project."
        confirmLabel="Delete dataset"
        destructive
        onConfirm={confirmDelete}
      />
    </div>
  );
}
