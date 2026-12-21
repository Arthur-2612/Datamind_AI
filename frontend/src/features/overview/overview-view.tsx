"use client";

import { FolderKanban } from "lucide-react";
import Link from "next/link";

import { PageHeader } from "@/components/layout/page-header";
import { EmptyState } from "@/components/states/empty-state";
import { ErrorState } from "@/components/states/error-state";
import { LoadingState } from "@/components/states/loading-state";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { useCurrentUser } from "@/features/auth/api";
import { useOverview } from "@/features/datasets/api";
import { DatasetList } from "@/features/datasets/dataset-list";
import { useCapabilities, type Capabilities } from "@/features/system/capabilities";
import { formatBytes, formatInteger } from "@/lib/format";

function StatusRow({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="grid gap-1 py-3 sm:grid-cols-[14rem_1fr] sm:gap-6">
      <dt className="text-fg-muted">{label}</dt>
      <dd className="text-fg">{children}</dd>
    </div>
  );
}

function WorkspaceStatus({ data }: { data: Capabilities }) {
  return (
    <dl className="divide-y divide-border">
      <StatusRow label="Analysis planning">
        {data.llm_configured ? (
          <Badge tone="success">Language model connected</Badge>
        ) : (
          <div className="grid gap-1.5">
            <Badge tone="warning" className="justify-self-start">
              Rule-based planner
            </Badge>
            <span className="text-fg-muted">
              No language model API key is configured. Analyses will use fixed plans and
              template-based summaries; every computation still runs normally.
            </span>
          </div>
        )}
      </StatusRow>
      <StatusRow label="Upload limit">
        <span className="tabular">
          {formatBytes(data.upload.max_bytes)} per file, up to {formatInteger(data.upload.max_rows)}{" "}
          rows and {formatInteger(data.upload.max_columns)} columns
        </span>
      </StatusRow>
      <StatusRow label="Accepted formats">
        {data.upload.formats.map((f) => f.toUpperCase()).join(", ")}
      </StatusRow>
      <StatusRow label="Password recovery by email">
        {data.auth.password_recovery_available ? "Available" : "Not configured on this server"}
      </StatusRow>
    </dl>
  );
}

/** Números reais da conta (vindos de /overview) e os datasets mais recentes. */
function WorkspaceSummary() {
  const overview = useOverview();

  if (overview.isPending) return <LoadingState label="Loading your workspace" rows={3} />;
  if (overview.isError) {
    return (
      <ErrorState
        error={overview.error}
        onRetry={() => overview.refetch()}
        retrying={overview.isFetching}
      />
    );
  }

  const data = overview.data;
  if (data.project_count === 0) {
    return (
      <EmptyState
        icon={FolderKanban}
        title="No projects yet"
        description="Create a project, then upload a CSV, Excel, Parquet or JSON file. DataMind describes every column and points out quality problems."
        action={
          <Button asChild>
            <Link href="/projects">Go to projects</Link>
          </Button>
        }
      />
    );
  }

  const counters = [
    ["Projects", data.project_count, "/projects"],
    ["Datasets", data.dataset_count, "/datasets"],
    ["Ready to explore", data.ready_dataset_count, "/datasets"],
  ] as const;

  return (
    <div className="grid gap-8">
      <dl className="flex flex-wrap gap-x-12 gap-y-4">
        {counters.map(([label, value, href]) => (
          <div key={label} className="grid gap-0.5">
            <dt className="text-sm text-fg-muted">{label}</dt>
            <dd className="text-xl font-semibold text-fg tabular">
              <Link href={href} className="hover:text-primary">
                {formatInteger(value)}
              </Link>
            </dd>
          </div>
        ))}
      </dl>
      <section aria-labelledby="recent-heading" className="grid gap-3">
        <h2 id="recent-heading" className="text-md font-semibold text-fg">
          Recent datasets
        </h2>
        {data.recent_datasets.length === 0 ? (
          <p className="text-fg-muted">
            No datasets yet. Open a project and upload a file to see it here.
          </p>
        ) : (
          <DatasetList datasets={data.recent_datasets} showProject />
        )}
      </section>
    </div>
  );
}

export function OverviewView() {
  const me = useCurrentUser();
  const capabilities = useCapabilities();
  const firstName = me.data?.name.split(" ")[0];

  return (
    <div className="grid gap-10">
      <PageHeader
        title={firstName ? `Welcome, ${firstName}` : "Overview"}
        description="Your workspace at a glance."
      />

      <WorkspaceSummary />

      <section aria-labelledby="workspace-heading" className="grid gap-3">
        <h2 id="workspace-heading" className="text-md font-semibold text-fg">
          Workspace configuration
        </h2>
        {capabilities.isPending ? (
          <div role="status" aria-label="Loading workspace configuration" className="grid gap-3">
            {[0, 1, 2, 3].map((i) => (
              <Skeleton key={i} className="h-6" />
            ))}
          </div>
        ) : capabilities.isError ? (
          <ErrorState
            error={capabilities.error}
            onRetry={() => capabilities.refetch()}
            retrying={capabilities.isFetching}
          />
        ) : (
          <WorkspaceStatus data={capabilities.data} />
        )}
      </section>
    </div>
  );
}
