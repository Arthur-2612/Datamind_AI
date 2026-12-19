"use client";

import { FolderKanban } from "lucide-react";

import { PageHeader } from "@/components/layout/page-header";
import { EmptyState } from "@/components/states/empty-state";
import { ErrorState } from "@/components/states/error-state";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
import { useCurrentUser } from "@/features/auth/api";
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

      <EmptyState
        icon={FolderKanban}
        title="No projects yet"
        description="Projects will hold your datasets, analyses and reports. Creating projects and uploading data is the next part of DataMind being built."
      />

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
