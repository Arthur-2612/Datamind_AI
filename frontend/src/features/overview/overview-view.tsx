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

import { SectionHeading } from "@/components/layout/section-heading";
import { LogoMark } from "@/components/layout/logo";
import { ErrorState } from "@/components/states/error-state";
import { LoadingState } from "@/components/states/loading-state";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { useAnalysisHistory } from "@/features/analyses/api";
import { AnalysisList } from "@/features/analyses/analysis-list";
import { useCurrentUser } from "@/features/auth/api";
import { useOverview, type OverviewStats } from "@/features/datasets/api";
import { DatasetList } from "@/features/datasets/dataset-list";
import { useCapabilities, type Capabilities } from "@/features/system/capabilities";
import { cn } from "@/lib/cn";
import { useI18n } from "@/i18n";

/**
 * Cabeçalho de boas-vindas. À direita, o "D" do logo em tamanho grande e um
 * arco de luz servem só de cenário (aria-hidden): não carregam informação.
 */
function Hero({ firstName }: { firstName?: string }) {
  const { t } = useI18n();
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
              {t("Welcome,")} <span className="text-primary">{firstName}</span>
            </>
          ) : (
            t("Overview")
          )}
        </h1>
        <p className="text-md text-fg-muted">{t("Your workspace at a glance.")}</p>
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
      className="group spotlight flex lift items-center gap-5 rounded-xl border border-border bg-surface px-6 py-5 hover:border-border-strong"
    >
      <Icon
        aria-hidden
        strokeWidth={1.5}
        className={cn(
          "size-10 shrink-0 transition-transform duration-500 ease-[var(--ease-spring)] group-hover:-translate-y-0.5 group-hover:scale-110",
          tone === "primary" ? "text-primary" : "text-success",
        )}
      />
      <span className="grid gap-0.5">
        <span className="text-fg-muted">{label}</span>
        <span className="type-display text-2xl font-bold text-fg tabular">{value}</span>
      </span>
    </Link>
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
    <div className="spotlight flex flex-col items-start gap-5 rounded-xl border border-border bg-surface px-6 py-6 sm:flex-row sm:items-center sm:px-8">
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
  const { t, fmt } = useI18n();
  return (
    <dl className="divide-y divide-border rounded-xl border border-border bg-surface">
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

/** As cinco análises mais recentes, de qualquer projeto. */
function RecentAnalyses() {
  const { t } = useI18n();
  const analyses = useAnalysisHistory({ limit: 5 });

  return (
    <section aria-labelledby="analyses-heading" className="grid gap-4">
      <SectionHeading id="analyses-heading" icon={ChartColumn}>
        {t("Recent analyses")}
      </SectionHeading>
      {analyses.isPending ? (
        <LoadingState label={t("Loading recent analyses")} rows={3} />
      ) : analyses.isError ? (
        <ErrorState
          error={analyses.error}
          onRetry={() => analyses.refetch()}
          retrying={analyses.isFetching}
        />
      ) : analyses.data.length === 0 ? (
        <EmptyPanel icon={ChartColumn}>
          {t("No analyses yet. Open a ready dataset and choose the kind of analysis to run.")}
        </EmptyPanel>
      ) : (
        <AnalysisList analyses={analyses.data} showDataset />
      )}
    </section>
  );
}

/** Números reais da conta (vindos de /overview) e os datasets mais recentes. */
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
        <h2 id="start-heading" className="type-display text-lg font-semibold text-fg">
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
      <SectionHeading id="recent-heading" icon={History}>
        {t("Recent datasets")}
      </SectionHeading>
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

function WorkspaceSummary() {
  const { t, fmt } = useI18n();
  const overview = useOverview();

  if (overview.isPending) return <LoadingState label={t("Loading your workspace")} rows={3} />;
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
  if (data.project_count === 0) return <NoProjects />;

  return (
    <div className="grid gap-10">
      <div className="grid gap-4 sm:grid-cols-3">
        <CounterCard
          icon={Folder}
          tone="primary"
          label={t("Projects")}
          value={fmt.formatInteger(data.project_count)}
          href="/projects"
        />
        <CounterCard
          icon={Database}
          tone="success"
          label={t("Datasets")}
          value={fmt.formatInteger(data.dataset_count)}
          href="/datasets"
        />
        <CounterCard
          icon={Zap}
          tone="primary"
          label={t("Ready to explore")}
          value={fmt.formatInteger(data.ready_dataset_count)}
          href="/datasets"
        />
      </div>

      <RecentDatasets datasets={data.recent_datasets} />

      {data.dataset_count > 0 ? <RecentAnalyses /> : null}
    </div>
  );
}

export function OverviewView() {
  const { t } = useI18n();
  const me = useCurrentUser();
  const capabilities = useCapabilities();
  const firstName = me.data?.name.split(" ")[0];

  return (
    <div className="grid gap-10">
      <Hero firstName={firstName} />

      <WorkspaceSummary />

      <section aria-labelledby="workspace-heading" className="grid gap-4">
        <SectionHeading id="workspace-heading" icon={Settings2}>
          {t("Workspace configuration")}
        </SectionHeading>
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
