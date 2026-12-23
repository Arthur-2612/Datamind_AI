"use client";

/**
 * Histórico (ADR-0017, item 8): todas as análises da pessoa, com filtros, e a
 * comparação de duas delas lado a lado pelos destaques do relatório.
 */
import { Columns2, History, X } from "lucide-react";
import Link from "next/link";
import { useRef, useState } from "react";

import { SectionHeading } from "@/components/layout/section-heading";
import { PageHeader } from "@/components/layout/page-header";
import { EmptyState } from "@/components/states/empty-state";
import { ErrorState } from "@/components/states/error-state";
import { LoadingState } from "@/components/states/loading-state";
import { Button } from "@/components/ui/button";
import { Select } from "@/components/ui/select";
import { Spinner } from "@/components/ui/spinner";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import {
  useAnalysisHistory,
  type Analysis,
  type AnalysisFilters,
  type AnalysisStatus,
  type AnalysisType,
} from "@/features/analyses/api";
import { AnalysisStatusBadge, TYPE_LABEL } from "@/features/analyses/labels";
import { ANALYSIS_TYPES } from "@/features/analyses/start-analysis";
import { useDatasets } from "@/features/datasets/api";
import { useProjects } from "@/features/projects/api";

import { Comparison } from "./comparison";
import { useI18n, type I18n, type MessageKey } from "@/i18n";

export const PAGE_SIZE = 50;
// O servidor devolve no máximo 200 por pedido; além disso, os filtros ajudam mais.
export const MAX_ROWS = 200;

const STATUSES: { value: AnalysisStatus; label: MessageKey }[] = [
  { value: "completed", label: "Completed" },
  { value: "failed", label: "Failed" },
  { value: "cancelled", label: "Cancelled" },
  { value: "running", label: "Running" },
  { value: "planning", label: "Planning" },
  { value: "queued", label: "Queued" },
];

interface Filters {
  project: string;
  dataset: string;
  type: AnalysisType | "";
  status: AnalysisStatus | "";
}

const NO_FILTERS: Filters = { project: "", dataset: "", type: "", status: "" };

function duration(analysis: Analysis, fmt: I18n["fmt"]): string {
  if (!analysis.started_at || !analysis.finished_at) return "—";
  return fmt.formatDuration(Date.parse(analysis.finished_at) - Date.parse(analysis.started_at));
}

function FilterBar({
  filters,
  onChange,
}: {
  filters: Filters;
  onChange: (filters: Filters) => void;
}) {
  const { t } = useI18n();
  const projects = useProjects();
  const datasets = useDatasets(filters.project || undefined);
  const active = Object.values(filters).some(Boolean);

  return (
    <fieldset className="grid gap-3">
      <legend className="sr-only">{t("Filters")}</legend>
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-[repeat(4,minmax(0,1fr))_auto] lg:items-end">
        <div className="grid gap-1.5">
          <label htmlFor="history-project" className="text-sm font-medium text-fg">
            {t("Project")}
          </label>
          <Select
            id="history-project"
            value={filters.project}
            // Outro projeto: o dataset escolhido deixa de valer.
            onChange={(event) => onChange({ ...filters, project: event.target.value, dataset: "" })}
          >
            <option value="">{t("All projects")}</option>
            {projects.data?.map((project) => (
              <option key={project.id} value={project.id}>
                {project.name}
              </option>
            ))}
          </Select>
        </div>
        <div className="grid gap-1.5">
          <label htmlFor="history-dataset" className="text-sm font-medium text-fg">
            {t("Dataset")}
          </label>
          <Select
            id="history-dataset"
            value={filters.dataset}
            onChange={(event) => onChange({ ...filters, dataset: event.target.value })}
          >
            <option value="">{t("All datasets")}</option>
            {datasets.data?.map((dataset) => (
              <option key={dataset.id} value={dataset.id}>
                {dataset.original_filename}
              </option>
            ))}
          </Select>
        </div>
        <div className="grid gap-1.5">
          <label htmlFor="history-type" className="text-sm font-medium text-fg">
            {t("Analysis")}
          </label>
          <Select
            id="history-type"
            value={filters.type}
            onChange={(event) =>
              onChange({ ...filters, type: event.target.value as Filters["type"] })
            }
          >
            <option value="">{t("All types")}</option>
            {ANALYSIS_TYPES.map((type) => (
              <option key={type} value={type}>
                {t(TYPE_LABEL[type])}
              </option>
            ))}
          </Select>
        </div>
        <div className="grid gap-1.5">
          <label htmlFor="history-status" className="text-sm font-medium text-fg">
            {t("Status")}
          </label>
          <Select
            id="history-status"
            value={filters.status}
            onChange={(event) =>
              onChange({ ...filters, status: event.target.value as Filters["status"] })
            }
          >
            <option value="">{t("All statuses")}</option>
            {STATUSES.map((status) => (
              <option key={status.value} value={status.value}>
                {t(status.label)}
              </option>
            ))}
          </Select>
        </div>
        <Button variant="ghost" onClick={() => onChange(NO_FILTERS)} disabled={!active}>
          <X aria-hidden />
          {t("Clear filters")}
        </Button>
      </div>
    </fieldset>
  );
}

function HistoryTable({
  analyses,
  selected,
  onToggle,
}: {
  analyses: readonly Analysis[];
  selected: string[];
  onToggle: (id: string) => void;
}) {
  const { t, fmt } = useI18n();
  const full = selected.length >= 2;
  return (
    <Table>
      <TableHeader>
        <TableRow className="hover:bg-transparent">
          <TableHead className="w-24">{t("Compare")}</TableHead>
          <TableHead>{t("Analysis")}</TableHead>
          <TableHead>{t("Dataset")}</TableHead>
          <TableHead>{t("Status")}</TableHead>
          <TableHead className="text-right">{t("Started")}</TableHead>
          <TableHead className="text-right">{t("Duration")}</TableHead>
        </TableRow>
      </TableHeader>
      <TableBody>
        {analyses.map((analysis) => {
          const checked = selected.includes(analysis.id);
          const name = t("{analysis} of {dataset}, {when}", {
            analysis: t(TYPE_LABEL[analysis.analysis_type]),
            dataset: analysis.dataset_name,
            when: fmt.formatRelativeTime(analysis.created_at),
          });
          return (
            <TableRow key={analysis.id}>
              <TableCell>
                <input
                  type="checkbox"
                  className="size-4 accent-primary"
                  aria-label={t("Compare {name}", { name })}
                  checked={checked}
                  disabled={full && !checked}
                  onChange={() => onToggle(analysis.id)}
                />
              </TableCell>
              <TableCell className="max-w-80">
                <Link
                  href={`/analyses/${analysis.id}`}
                  className="block truncate font-medium text-fg hover:text-primary hover:underline"
                >
                  {t(TYPE_LABEL[analysis.analysis_type])}
                </Link>
                {analysis.question ? (
                  <p className="truncate text-sm text-fg-muted">{analysis.question}</p>
                ) : null}
              </TableCell>
              <TableCell className="max-w-56 text-fg-muted">
                <span className="block truncate">{analysis.dataset_name}</span>
                <span className="block truncate text-sm">{analysis.project_name}</span>
              </TableCell>
              <TableCell>
                <AnalysisStatusBadge status={analysis.status} />
              </TableCell>
              <TableCell className="text-right whitespace-nowrap text-fg-muted">
                {fmt.formatRelativeTime(analysis.created_at)}
              </TableCell>
              <TableCell className="text-right whitespace-nowrap text-fg-muted tabular">
                {duration(analysis, fmt)}
              </TableCell>
            </TableRow>
          );
        })}
      </TableBody>
    </Table>
  );
}

/**
 * A tela de análises: a lista de tudo que você rodou, com filtros e a
 * comparação lado a lado. Antes havia uma tela "Análises" só com as 50 mais
 * recentes e outra "Histórico" com filtros; eram a mesma lista, então ficou uma.
 */
export function HistoryView() {
  const { t } = useI18n();
  const [filters, setFilters] = useState<Filters>(NO_FILTERS);
  const [limit, setLimit] = useState(PAGE_SIZE);
  const [selected, setSelected] = useState<string[]>([]);
  const comparison = useRef<HTMLElement>(null);

  const query: AnalysisFilters = {
    limit,
    ...(filters.project ? { project_id: filters.project } : {}),
    ...(filters.dataset ? { dataset_id: filters.dataset } : {}),
    ...(filters.type ? { analysis_type: filters.type } : {}),
    ...(filters.status ? { status: filters.status } : {}),
  };
  const history = useAnalysisHistory(query);
  const filtered = Object.values(filters).some(Boolean);

  function changeFilters(next: Filters) {
    setFilters(next);
    setLimit(PAGE_SIZE);
  }

  function toggle(id: string) {
    const next = selected.includes(id)
      ? selected.filter((item) => item !== id)
      : [...selected, id].slice(-2);
    setSelected(next);
    // Com duas escolhidas, a comparação aparece acima da lista: levamos a tela até ela.
    if (next.length === 2) {
      requestAnimationFrame(() => comparison.current?.scrollIntoView?.({ block: "start" }));
    }
  }

  return (
    <div className="grid gap-8">
      <PageHeader
        title={t("Analyses")}
        description={t(
          "Every analysis you ran. Filter the list, or pick two analyses to compare their results side by side.",
        )}
      />
      <FilterBar filters={filters} onChange={changeFilters} />

      {selected.length === 2 ? (
        <section ref={comparison} aria-labelledby="comparison-heading" className="grid gap-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <SectionHeading id="comparison-heading" icon={Columns2}>
              {t("Comparison")}
            </SectionHeading>
            <Button variant="secondary" size="sm" onClick={() => setSelected([])}>
              <X aria-hidden />
              {t("Clear comparison")}
            </Button>
          </div>
          <Comparison leftId={selected[0]!} rightId={selected[1]!} />
        </section>
      ) : (
        <p role="status" className="text-sm text-fg-muted">
          {selected.length === 1
            ? t("1 analysis selected. Pick one more to compare.")
            : t("Pick two analyses in the list to compare them.")}
        </p>
      )}

      {history.isPending ? (
        <LoadingState label={t("Loading analyses")} rows={5} />
      ) : history.isError ? (
        <ErrorState
          error={history.error}
          onRetry={() => history.refetch()}
          retrying={history.isFetching}
        />
      ) : history.data.length === 0 ? (
        filtered ? (
          <EmptyState
            icon={History}
            title={t("No analysis matches these filters")}
            description={t("Change or clear the filters to see more.")}
            action={
              <Button variant="secondary" onClick={() => changeFilters(NO_FILTERS)}>
                {t("Clear filters")}
              </Button>
            }
          />
        ) : (
          <EmptyState
            icon={History}
            title={t("No analyses yet")}
            description={t("Analyses you run on your datasets are listed here.")}
            action={
              <Button asChild>
                <Link href="/datasets">{t("Go to datasets")}</Link>
              </Button>
            }
          />
        )
      ) : (
        <div className="grid gap-4">
          <HistoryTable analyses={history.data} selected={selected} onToggle={toggle} />
          {history.data.length >= MAX_ROWS ? (
            <p className="text-sm text-fg-muted">
              {t("Showing the")} {MAX_ROWS}{" "}
              {t("most recent. Use the filters to find older analyses.")}
            </p>
          ) : history.data.length >= limit ? (
            <Button
              variant="secondary"
              className="justify-self-start"
              onClick={() => setLimit(Math.min(limit + PAGE_SIZE, MAX_ROWS))}
              disabled={history.isFetching}
            >
              {history.isFetching ? <Spinner /> : null}
              {t("Show more")}
            </Button>
          ) : null}
        </div>
      )}
    </div>
  );
}
