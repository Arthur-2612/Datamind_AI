"use client";

/**
 * Lista de modelos (ADR-0018): todo modelo recomendado por um treino, com a
 * versão e a métrica principal. Marque dois ou mais do mesmo tipo de
 * problema para compará-los.
 */
import { Boxes, X } from "lucide-react";
import Link from "next/link";
import { useRef, useState } from "react";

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
import { useProjects } from "@/features/projects/api";
import { formatDate, formatNumber } from "@/lib/format";

import { PROBLEM_LABEL, useModels, type Model, type ModelFilters } from "./api";
import { canCompareWith } from "./compare";
import { ModelComparison, modelLabel } from "./model-comparison";

export const PAGE_SIZE = 50;
export const MAX_ROWS = 200;
export const MAX_COMPARED = 4;

/** A primeira métrica guardada é a da validação cruzada, a usada para recomendar. */
function mainMetric(model: Model): string {
  const metric = model.metrics[0];
  return metric ? `${metric.name} ${formatNumber(metric.value)}` : "—";
}

export function ModelsView() {
  const [project, setProject] = useState("");
  const [limit, setLimit] = useState(PAGE_SIZE);
  const [selected, setSelected] = useState<Model[]>([]);
  const comparison = useRef<HTMLElement>(null);
  const projects = useProjects();

  const filters: ModelFilters = { limit, ...(project ? { project_id: project } : {}) };
  const models = useModels(filters);

  function toggle(model: Model) {
    const next = selected.some((m) => m.id === model.id)
      ? selected.filter((m) => m.id !== model.id)
      : [...selected, model];
    setSelected(next);
    if (next.length === 2 && selected.length === 1) {
      requestAnimationFrame(() => comparison.current?.scrollIntoView?.({ block: "start" }));
    }
  }

  const selectionHint =
    selected.length === 0
      ? "Pick two or more models of the same problem type to compare their metrics."
      : selected.length === 1
        ? `1 ${PROBLEM_LABEL[selected[0]!.problem_type].toLowerCase()} model selected. Pick at least one more.`
        : null;

  return (
    <div className="grid gap-8">
      <PageHeader
        title="Models"
        description="Each training keeps its recommended model here, with a new version every time. Open one to make predictions."
      />

      <div className="grid max-w-xs gap-1.5">
        <label htmlFor="models-project" className="text-sm font-medium text-fg">
          Project
        </label>
        <Select
          id="models-project"
          value={project}
          onChange={(event) => {
            setProject(event.target.value);
            setLimit(PAGE_SIZE);
            setSelected([]);
          }}
        >
          <option value="">All projects</option>
          {projects.data?.map((item) => (
            <option key={item.id} value={item.id}>
              {item.name}
            </option>
          ))}
        </Select>
      </div>

      {selected.length >= 2 ? (
        <section ref={comparison} aria-labelledby="model-comparison" className="grid gap-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h2 id="model-comparison" className="text-lg font-semibold text-fg">
              Comparison
            </h2>
            <Button variant="secondary" size="sm" onClick={() => setSelected([])}>
              <X aria-hidden />
              Clear comparison
            </Button>
          </div>
          <ModelComparison models={selected} />
        </section>
      ) : null}

      {models.isPending ? (
        <LoadingState label="Loading models" rows={4} />
      ) : models.isError ? (
        <ErrorState
          error={models.error}
          onRetry={() => models.refetch()}
          retrying={models.isFetching}
        />
      ) : models.data.length === 0 ? (
        <EmptyState
          icon={Boxes}
          title={project ? "No models in this project" : "No models yet"}
          description="Run a machine learning analysis with a column to predict. When a model beats the baseline, it is saved here."
          action={
            <Button asChild>
              <Link href="/datasets">Go to datasets</Link>
            </Button>
          }
        />
      ) : (
        <div className="grid gap-4">
          {selectionHint ? (
            <p role="status" className="text-sm text-fg-muted">
              {selectionHint}
            </p>
          ) : null}
          <Table>
            <TableHeader>
              <TableRow className="hover:bg-transparent">
                <TableHead className="w-24">Compare</TableHead>
                <TableHead>Model</TableHead>
                <TableHead>Problem</TableHead>
                <TableHead>Trained on</TableHead>
                <TableHead className="text-right">Main metric</TableHead>
                <TableHead className="text-right">Trained</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {models.data.map((model) => {
                const checked = selected.some((m) => m.id === model.id);
                const blocked =
                  !checked && (!canCompareWith(selected, model) || selected.length >= MAX_COMPARED);
                return (
                  <TableRow key={model.id}>
                    <TableCell>
                      <input
                        type="checkbox"
                        className="size-4 accent-primary"
                        aria-label={`Compare ${modelLabel(model)}`}
                        checked={checked}
                        disabled={blocked}
                        onChange={() => toggle(model)}
                      />
                    </TableCell>
                    <TableCell className="max-w-72">
                      <Link
                        href={`/models/${model.id}`}
                        className="block truncate font-medium text-fg hover:text-primary hover:underline"
                      >
                        {modelLabel(model)}
                      </Link>
                      <span className="block truncate text-sm text-fg-muted">
                        {model.algorithm}
                      </span>
                    </TableCell>
                    <TableCell className="text-fg-muted">
                      {PROBLEM_LABEL[model.problem_type]}
                    </TableCell>
                    <TableCell className="max-w-56 text-fg-muted">
                      <span className="block truncate">
                        {model.dataset_name}, version {model.dataset_version_number}
                      </span>
                      <span className="block truncate text-sm">{model.project_name}</span>
                    </TableCell>
                    <TableCell className="text-right whitespace-nowrap text-fg tabular">
                      {mainMetric(model)}
                    </TableCell>
                    <TableCell className="text-right whitespace-nowrap text-fg-muted">
                      {formatDate(model.created_at)}
                    </TableCell>
                  </TableRow>
                );
              })}
            </TableBody>
          </Table>
          {models.data.length >= MAX_ROWS ? (
            <p className="text-sm text-fg-muted">
              Showing the {MAX_ROWS} most recent. Pick a project to find older models.
            </p>
          ) : models.data.length >= limit ? (
            <Button
              variant="secondary"
              className="justify-self-start"
              onClick={() => setLimit(Math.min(limit + PAGE_SIZE, MAX_ROWS))}
              disabled={models.isFetching}
            >
              {models.isFetching ? <Spinner /> : null}
              Show more
            </Button>
          ) : null}
        </div>
      )}
    </div>
  );
}
