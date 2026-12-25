"use client";

/**
 * O topo da visão geral: o dataset mais recente desenhado com as próprias
 * linhas, e as últimas análises com o que cada uma encontrou.
 */
import Link from "next/link";
import { useState } from "react";

import { useRowsEach } from "@/components/field/field";
import { ErrorState } from "@/components/states/error-state";
import { LoadingState } from "@/components/states/loading-state";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { useAnalysis, useAnalysisHistory, type Analysis } from "@/features/analyses/api";
import { finding } from "@/features/analyses/finding";
import { AnalysisStatusBadge, TYPE_LABEL } from "@/features/analyses/labels";
import { useDataset, type Dataset, type DatasetProfile } from "@/features/datasets/api";
import { chartableColumns } from "@/features/datasets/bands";
import { ColumnHistogram } from "@/features/datasets/column-field";
import { cn } from "@/lib/cn";
import { useI18n } from "@/i18n";

/** Atalhos de coluna na visão geral; a página do dataset mostra todas. */
const COLUMN_SHORTCUTS = 5;

/**
 * O achado mora no detalhe da análise, não na lista: cada linha busca o seu
 * depois que a tela aparece. Enquanto não chega, o lugar fica reservado.
 */
function Finding({ analysis }: { analysis: Analysis }) {
  const i18n = useI18n();
  const detail = useAnalysis(analysis.id, { poll: false });
  if (detail.isPending) return <Skeleton className="mt-1 h-4 w-52" />;
  const text = detail.data ? finding(detail.data, i18n) : null;
  return text ? <p className="text-sm text-fg-muted">{text}</p> : null;
}

function duration(analysis: Analysis): number | null {
  if (!analysis.started_at || !analysis.finished_at) return null;
  return Date.parse(analysis.finished_at) - Date.parse(analysis.started_at);
}

export function RecentFindings() {
  const { t, fmt } = useI18n();
  const analyses = useAnalysisHistory({ limit: 5 });

  return (
    <section aria-labelledby="analyses-heading" className="grid content-start gap-4">
      <h2 id="analyses-heading" className="type-display text-lg text-fg">
        {t("Recent analyses")}
      </h2>
      {analyses.isPending ? (
        <LoadingState label={t("Loading recent analyses")} rows={3} />
      ) : analyses.isError ? (
        <ErrorState
          error={analyses.error}
          onRetry={() => analyses.refetch()}
          retrying={analyses.isFetching}
        />
      ) : analyses.data.length === 0 ? (
        <p className="max-w-md text-fg-muted">
          {t("No analyses yet. Open a ready dataset and choose the kind of analysis to run.")}
        </p>
      ) : (
        <ul className="grid gap-1">
          {analyses.data.map((analysis) => {
            const took = duration(analysis);
            const done = analysis.status === "completed";
            return (
              <li
                key={analysis.id}
                className="relative -ml-3 flex items-start justify-between gap-4 rounded-d py-2 pr-6 pl-3 transition-colors [--d:28px] hover:bg-surface"
              >
                <div className="min-w-0">
                  <Link
                    href={`/analyses/${analysis.id}`}
                    // A área clicável é a linha inteira; o nome acessível continua sendo o título.
                    className="font-semibold text-fg after:absolute after:inset-0 after:rounded-[inherit]"
                  >
                    {t(TYPE_LABEL[analysis.analysis_type])}
                  </Link>
                  {done ? <Finding analysis={analysis} /> : null}
                </div>
                {done ? (
                  <span className="shrink-0 text-sm text-fg-muted tabular">
                    {took === null
                      ? fmt.formatRelativeTime(analysis.created_at)
                      : fmt.formatDuration(took)}
                  </span>
                ) : (
                  <AnalysisStatusBadge status={analysis.status} />
                )}
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}

function ReadyDataset({
  firstName,
  dataset,
  profile,
}: {
  firstName: string;
  dataset: Dataset;
  profile: DatasetProfile;
}) {
  const { t, fmt } = useI18n();
  const columns = chartableColumns(profile.columns, COLUMN_SHORTCUTS);
  const [selected, setSelected] = useState(columns[0]?.name);
  const column = columns.find((c) => c.name === selected) ?? columns[0];
  const rowsEach = useRowsEach(profile.row_count);
  const file = dataset.original_filename;

  return (
    // No celular o desenho vem logo depois dos botões que o mudam; na tela larga, embaixo de tudo.
    <div className="grid grid-cols-[minmax(0,1fr)] gap-x-20 gap-y-10 lg:grid-cols-[minmax(0,1fr)_minmax(0,0.72fr)] lg:gap-y-7">
      <div className="grid content-start gap-5">
        <h1 className="type-display text-2xl text-balance text-fg md:text-3xl xl:text-4xl">
          {t("Welcome, {name}. These are your {rows} rows.", {
            name: firstName,
            rows: fmt.formatInteger(profile.row_count),
          })}
        </h1>
        <p className="max-w-xl text-md text-fg-muted">
          {rowsEach === 1
            ? t("Each square is one row of {file}.", { file })
            : t("Each square is {n} rows of {file}.", {
                n: fmt.formatInteger(rowsEach),
                file,
              })}{" "}
          {columns.length > 1 ? t("Choose a column and they stack again.") : null}
        </p>
        {columns.length > 1 ? (
          <div role="group" aria-label={t("Stack by")} className="flex flex-wrap gap-2">
            {columns.map(({ name }) => (
              <button
                key={name}
                type="button"
                aria-pressed={name === column?.name}
                onClick={() => setSelected(name)}
                className={cn(
                  "h-10 max-w-56 truncate rounded-d pr-5 pl-3.5 text-base font-medium transition-colors [--d:20px]",
                  name === column?.name
                    ? "bg-fg text-bg"
                    : "bg-surface text-fg hover:bg-surface-hover",
                )}
              >
                {name}
              </button>
            ))}
          </div>
        ) : null}
        <div className="flex flex-wrap gap-3 pt-1">
          <Button asChild size="lg">
            <Link href={`/datasets/${dataset.id}#analyses-heading`}>{t("Run analysis")}</Link>
          </Button>
          <Button asChild size="lg" variant="secondary">
            <Link href={`/datasets/${dataset.id}`}>{t("Open dataset")}</Link>
          </Button>
        </div>
      </div>
      {column ? (
        <div className="bleed px-1 lg:order-last lg:col-span-2">
          <ColumnHistogram column={column} rowCount={profile.row_count} />
        </div>
      ) : null}
      <RecentFindings />
    </div>
  );
}

/** Sem dataset pronto (nenhum ainda, ou o arquivo está sendo lido), só a saudação. */
export function Greeting({ firstName }: { firstName: string }) {
  const { t } = useI18n();
  return (
    <div className="grid gap-2">
      <h1 className="type-display text-2xl text-fg md:text-3xl xl:text-4xl">
        {t("Welcome, {name}", { name: firstName })}
      </h1>
      <p className="text-md text-fg-muted">{t("Your workspace at a glance.")}</p>
    </div>
  );
}

export function DatasetHero({ firstName, dataset }: { firstName: string; dataset: Dataset }) {
  const { t } = useI18n();
  const detail = useDataset(dataset.id);
  if (detail.isPending) return <LoadingState label={t("Loading dataset")} rows={3} />;
  // Se o perfil não veio, a visão geral continua útil sem o desenho.
  if (!detail.data?.profile) return <Greeting firstName={firstName} />;
  return <ReadyDataset firstName={firstName} dataset={dataset} profile={detail.data.profile} />;
}
