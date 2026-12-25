"use client";

import { DatabaseZap, FolderPlus, Upload, type LucideIcon } from "lucide-react";
import Link from "next/link";

import { SectionHeading } from "@/components/layout/section-heading";
import { ErrorState } from "@/components/states/error-state";
import { LoadingState } from "@/components/states/loading-state";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { useCurrentUser } from "@/features/auth/api";
import { useOverview, type OverviewStats } from "@/features/datasets/api";
import { DatasetList } from "@/features/datasets/dataset-list";
import { useCapabilities, type Capabilities } from "@/features/system/capabilities";
import { useI18n } from "@/i18n";

import { DatasetHero, Greeting, RecentFindings } from "./dataset-hero";

/** Um contador real da conta. O número e o nome formam um link só. */
function Counter({ label, value, href }: { label: string; value: string; href: string }) {
  return (
    <li>
      <Link href={href} className="group flex items-baseline gap-3 rounded-md">
        <span className="type-display text-3xl text-fg tabular">{value}</span>
        <span className="text-md text-fg-muted transition-colors group-hover:text-fg">{label}</span>
      </Link>
    </li>
  );
}

/** Painel vazio com uma ilustração simples e a próxima ação. */
function EmptyPanel({
  icon: Icon,
  children,
  action,
}: {
  icon: LucideIcon;
  children: React.ReactNode;
  action?: React.ReactNode;
}) {
  return (
    <div className="flex flex-col items-start gap-5 rounded-xl bg-surface px-6 py-6 sm:flex-row sm:items-center sm:px-8">
      <span className="grid size-14 shrink-0 place-items-center rounded-d bg-primary text-primary-fg [--d:28px]">
        <Icon aria-hidden strokeWidth={1.5} className="size-7" />
      </span>
      <div className="grid flex-1 gap-1 text-fg-muted">{children}</div>
      {action}
    </div>
  );
}

function StatusRow({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="grid gap-1 px-6 py-4 sm:grid-cols-[14rem_1fr] sm:gap-6">
      <dt className="text-fg-muted">{label}</dt>
      <dd className="text-fg">{children}</dd>
    </div>
  );
}

function WorkspaceStatus({ data }: { data: Capabilities }) {
  const { t, fmt } = useI18n();
  return (
    <dl className="divide-y divide-border rounded-xl bg-surface">
      <StatusRow label={t("Analysis planning")}>
        {data.llm_configured ? (
          <Badge tone="success">{t("Language model connected")}</Badge>
        ) : (
          <div className="grid gap-1.5">
            <Badge tone="info" className="justify-self-start">
              {t("Rule-based planner")}
            </Badge>
            <span className="text-fg-muted">
              {t(
                "No language model API key is configured. Analyses use fixed plans and template-based summaries, and every calculation still runs normally.",
              )}
            </span>
          </div>
        )}
      </StatusRow>
      <StatusRow label={t("Upload limit")}>
        <span className="tabular">
          {fmt.formatBytes(data.upload.max_bytes)} {t("per file, up to")}{" "}
          {fmt.formatInteger(data.upload.max_rows)} {t("rows and")}{" "}
          {fmt.formatInteger(data.upload.max_columns)} {t("columns")}
        </span>
      </StatusRow>
      <StatusRow label={t("Accepted formats")}>
        {data.upload.formats.map((f) => f.toUpperCase()).join(", ")}
      </StatusRow>
      <StatusRow label={t("Password recovery by email")}>
        {data.auth.password_recovery_available
          ? t("Available")
          : t("Not configured on this server")}
      </StatusRow>
    </dl>
  );
}

/** Primeiro acesso: ainda não há projetos, então mostramos o primeiro passo. */
function NoProjects() {
  const { t } = useI18n();
  return (
    <section aria-labelledby="start-heading" className="grid gap-4">
      <EmptyPanel
        icon={FolderPlus}
        action={
          <Button asChild>
            <Link href="/projects">{t("Go to projects")}</Link>
          </Button>
        }
      >
        <h2 id="start-heading" className="type-display text-lg text-fg">
          {t("No projects yet")}
        </h2>
        <p>
          {t(
            "Create a project, then upload a CSV, Excel, Parquet or JSON file. DataMind describes every column and points out quality problems.",
          )}
        </p>
      </EmptyPanel>
    </section>
  );
}

function RecentDatasets({ datasets }: { datasets: OverviewStats["recent_datasets"] }) {
  const { t } = useI18n();
  return (
    <section aria-labelledby="recent-heading" className="grid gap-4">
      <SectionHeading id="recent-heading">{t("Recent datasets")}</SectionHeading>
      {datasets.length === 0 ? (
        <EmptyPanel
          icon={DatabaseZap}
          action={
            <Button asChild variant="secondary">
              <Link href="/projects">
                <Upload aria-hidden />
                {t("Upload a file")}
              </Link>
            </Button>
          }
        >
          {t("No datasets yet. Open a project and upload a file to see it here.")}
        </EmptyPanel>
      ) : (
        <DatasetList datasets={datasets} showProject />
      )}
    </section>
  );
}

function WorkspaceSummary({ firstName }: { firstName: string }) {
  const { t, fmt } = useI18n();
  const overview = useOverview();

  if (overview.isPending) return <LoadingState label={t("Loading your workspace")} rows={3} />;
  if (overview.isError) {
    return (
      <div className="grid gap-10">
        <Greeting firstName={firstName} />
        <ErrorState
          error={overview.error}
          onRetry={() => overview.refetch()}
          retrying={overview.isFetching}
        />
      </div>
    );
  }

  const data = overview.data;
  const latestReady = data.recent_datasets.find((dataset) => dataset.status === "ready");

  return (
    <div className="grid gap-16">
      {latestReady ? (
        <DatasetHero key={latestReady.id} firstName={firstName} dataset={latestReady} />
      ) : (
        <Greeting firstName={firstName} />
      )}
      {data.project_count === 0 ? (
        <NoProjects />
      ) : (
        <>
          <ul className="flex flex-wrap gap-x-14 gap-y-4">
            <Counter
              label={t("Projects")}
              value={fmt.formatInteger(data.project_count)}
              href="/projects"
            />
            <Counter
              label={t("Datasets")}
              value={fmt.formatInteger(data.dataset_count)}
              href="/datasets"
            />
            <Counter
              label={t("Ready to explore")}
              value={fmt.formatInteger(data.ready_dataset_count)}
              href="/datasets"
            />
          </ul>
          <RecentDatasets datasets={data.recent_datasets} />
          {/* Com um dataset pronto, as análises recentes já aparecem no topo. */}
          {data.dataset_count > 0 && !latestReady ? <RecentFindings /> : null}
        </>
      )}
    </div>
  );
}

export function OverviewView() {
  const { t } = useI18n();
  const me = useCurrentUser();
  const capabilities = useCapabilities();
  const firstName = me.data?.name.split(" ")[0] ?? "";

  return (
    <div className="grid gap-16">
      <WorkspaceSummary firstName={firstName} />

      <section aria-labelledby="workspace-heading" className="grid gap-4">
        <SectionHeading id="workspace-heading">{t("Workspace configuration")}</SectionHeading>
        {capabilities.isPending ? (
          <div
            role="status"
            aria-label={t("Loading workspace configuration")}
            className="grid gap-3"
          >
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
