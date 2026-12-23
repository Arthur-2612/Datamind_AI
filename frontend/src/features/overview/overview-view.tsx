"use client";

import {
  ChartColumn,
  Database,
  DatabaseZap,
  Folder,
  FolderPlus,
  History,
  Settings2,
  Upload,
  Zap,
  type LucideIcon,
} from "lucide-react";
import Link from "next/link";

import { LogoMark } from "@/components/layout/logo";
import { ErrorState } from "@/components/states/error-state";
import { LoadingState } from "@/components/states/loading-state";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { useAnalysisHistory } from "@/features/analyses/api";
import { AnalysisList } from "@/features/analyses/analysis-list";
import { useCurrentUser } from "@/features/auth/api";
import { useOverview } from "@/features/datasets/api";
import { DatasetList } from "@/features/datasets/dataset-list";
import { useCapabilities, type Capabilities } from "@/features/system/capabilities";
import { cn } from "@/lib/cn";
import { formatBytes, formatInteger } from "@/lib/format";

/**
 * Cabeçalho de boas-vindas. À direita, o "D" do logo em tamanho grande e um
 * arco de luz servem só de cenário (aria-hidden): não carregam informação.
 */
function Hero({ firstName }: { firstName?: string }) {
  return (
    <div className="relative -mx-4 -mt-8 overflow-hidden px-4 pt-8 pb-2 md:-mx-10 md:-mt-10 md:flex md:min-h-44 md:items-center md:px-10 md:pt-6 md:pb-0">
      <div
        aria-hidden
        className="pointer-events-none absolute inset-y-0 right-0 hidden w-[55%] md:block"
      >
        <svg viewBox="0 0 600 260" preserveAspectRatio="xMaxYMin slice" className="h-full w-full">
          <defs>
            <linearGradient id="hero-arc" x1="0" x2="1" y1="1" y2="0">
              <stop offset="0" stopColor="var(--primary)" stopOpacity="0" />
              <stop offset="0.55" stopColor="var(--primary)" stopOpacity="0.9" />
              <stop offset="1" stopColor="var(--primary)" stopOpacity="0" />
            </linearGradient>
          </defs>
          <path
            d="M60 270 C 200 120, 360 30, 620 10"
            stroke="url(#hero-arc)"
            strokeWidth="1.5"
            fill="none"
          />
          <path
            d="M150 270 C 270 160, 400 80, 620 60"
            stroke="url(#hero-arc)"
            strokeWidth="1"
            fill="none"
            opacity="0.45"
          />
        </svg>
        <LogoMark className="absolute top-1/2 right-10 size-36 -translate-y-1/2 opacity-25 lg:right-16" />
      </div>
      <div className="relative grid gap-2">
        <h1 className="type-display text-3xl font-bold text-fg">
          {firstName ? (
            <>
              Welcome, <span className="text-primary">{firstName}</span>
            </>
          ) : (
            "Overview"
          )}
        </h1>
        <p className="text-md text-fg-muted">Your workspace at a glance.</p>
      </div>
    </div>
  );
}

/** Um contador real da conta, com ícone colorido. O cartão inteiro é um link. */
function CounterCard({
  icon: Icon,
  label,
  value,
  href,
  tone,
}: {
  icon: LucideIcon;
  label: string;
  value: string;
  href: string;
  tone: "primary" | "success";
}) {
  return (
    <Link
      href={href}
      className="group flex items-center gap-5 rounded-xl border border-border bg-surface px-6 py-5 transition-colors hover:border-border-strong hover:bg-surface-hover"
    >
      <Icon
        aria-hidden
        strokeWidth={1.5}
        className={cn("size-10 shrink-0", tone === "primary" ? "text-primary" : "text-success")}
      />
      <span className="grid gap-0.5">
        <span className="text-fg-muted">{label}</span>
        <span className="type-display text-2xl font-bold text-fg tabular">{value}</span>
      </span>
    </Link>
  );
}

/** Título de seção com ícone, como nos painéis de instrumento. */
function SectionHeading({
  id,
  icon: Icon,
  children,
}: {
  id: string;
  icon: LucideIcon;
  children: string;
}) {
  return (
    <h2 id={id} className="flex items-center gap-3 type-display text-lg font-semibold text-fg">
      <Icon aria-hidden strokeWidth={1.75} className="size-5 text-primary" />
      {children}
    </h2>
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
    <div className="flex flex-col items-start gap-5 rounded-xl border border-border bg-surface px-6 py-6 sm:flex-row sm:items-center sm:px-8">
      <span className="grid size-14 shrink-0 place-items-center rounded-xl bg-primary-subtle text-primary">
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
  return (
    <dl className="divide-y divide-border rounded-xl border border-border bg-surface">
      <StatusRow label="Analysis planning">
        {data.llm_configured ? (
          <Badge tone="success">Language model connected</Badge>
        ) : (
          <div className="grid gap-1.5">
            <Badge tone="info" className="justify-self-start">
              Rule-based planner
            </Badge>
            <span className="text-fg-muted">
              No language model API key is configured. Analyses use fixed plans and template-based
              summaries, and every calculation still runs normally.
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

/** As cinco análises mais recentes, de qualquer projeto. */
function RecentAnalyses() {
  const analyses = useAnalysisHistory({ limit: 5 });

  return (
    <section aria-labelledby="analyses-heading" className="grid gap-4">
      <SectionHeading id="analyses-heading" icon={ChartColumn}>
        Recent analyses
      </SectionHeading>
      {analyses.isPending ? (
        <LoadingState label="Loading recent analyses" rows={3} />
      ) : analyses.isError ? (
        <ErrorState
          error={analyses.error}
          onRetry={() => analyses.refetch()}
          retrying={analyses.isFetching}
        />
      ) : analyses.data.length === 0 ? (
        <EmptyPanel icon={ChartColumn}>
          No analyses yet. Open a ready dataset and choose the kind of analysis to run.
        </EmptyPanel>
      ) : (
        <AnalysisList analyses={analyses.data} showDataset />
      )}
    </section>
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
      <section aria-labelledby="start-heading" className="grid gap-4">
        <EmptyPanel
          icon={FolderPlus}
          action={
            <Button asChild>
              <Link href="/projects">Go to projects</Link>
            </Button>
          }
        >
          <h2 id="start-heading" className="type-display text-lg font-semibold text-fg">
            No projects yet
          </h2>
          <p>
            Create a project, then upload a CSV, Excel, Parquet or JSON file. DataMind describes
            every column and points out quality problems.
          </p>
        </EmptyPanel>
      </section>
    );
  }

  return (
    <div className="grid gap-10">
      <div className="grid gap-4 sm:grid-cols-3">
        <CounterCard
          icon={Folder}
          tone="primary"
          label="Projects"
          value={formatInteger(data.project_count)}
          href="/projects"
        />
        <CounterCard
          icon={Database}
          tone="success"
          label="Datasets"
          value={formatInteger(data.dataset_count)}
          href="/datasets"
        />
        <CounterCard
          icon={Zap}
          tone="primary"
          label="Ready to explore"
          value={formatInteger(data.ready_dataset_count)}
          href="/datasets"
        />
      </div>

      <section aria-labelledby="recent-heading" className="grid gap-4">
        <SectionHeading id="recent-heading" icon={History}>
          Recent datasets
        </SectionHeading>
        {data.recent_datasets.length === 0 ? (
          <EmptyPanel
            icon={DatabaseZap}
            action={
              <Button asChild variant="secondary">
                <Link href="/projects">
                  <Upload aria-hidden />
                  Upload a file
                </Link>
              </Button>
            }
          >
            No datasets yet. Open a project and upload a file to see it here.
          </EmptyPanel>
        ) : (
          <DatasetList datasets={data.recent_datasets} showProject />
        )}
      </section>

      {data.dataset_count > 0 ? <RecentAnalyses /> : null}
    </div>
  );
}

export function OverviewView() {
  const me = useCurrentUser();
  const capabilities = useCapabilities();
  const firstName = me.data?.name.split(" ")[0];

  return (
    <div className="grid gap-10">
      <Hero firstName={firstName} />

      <WorkspaceSummary />

      <section aria-labelledby="workspace-heading" className="grid gap-4">
        <SectionHeading id="workspace-heading" icon={Settings2}>
          Workspace configuration
        </SectionHeading>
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
