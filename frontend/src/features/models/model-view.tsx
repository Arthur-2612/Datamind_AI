"use client";

/**
 * Página de um modelo (ModelCard, ADR-0018): de onde ele veio, as métricas
 * calculadas no treino, as colunas que ele usa e as previsões.
 */
import { ArrowLeft, Boxes, Trash2 } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";

import { PageHeader } from "@/components/layout/page-header";
import { ConfirmationDialog } from "@/components/states/confirmation-dialog";
import { EmptyState } from "@/components/states/empty-state";
import { describeError, ErrorState } from "@/components/states/error-state";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { toast } from "@/components/ui/toaster";
import { formatDate, formatInteger, formatNumber } from "@/lib/format";
import { ApiError } from "@/services/api-client";

import { PROBLEM_LABEL, useDeleteModel, useModel, type InputColumn, type Model } from "./api";
import { BatchPrediction } from "./batch-prediction";
import { modelLabel } from "./model-comparison";
import { PredictionForm } from "./prediction-form";

const TYPE_TEXT: Record<InputColumn["type"], string> = {
  number: "Number",
  boolean: "Yes or no",
  category: "Category",
};

function BackLink() {
  return (
    <Link
      href="/models"
      className="inline-flex items-center gap-1.5 text-sm text-fg-muted hover:text-fg"
    >
      <ArrowLeft aria-hidden className="size-4" />
      Models
    </Link>
  );
}

function DeleteModel({ model }: { model: Model }) {
  const [open, setOpen] = useState(false);
  const remove = useDeleteModel();
  const router = useRouter();

  async function confirm() {
    try {
      await remove.mutateAsync(model.id);
      toast.success(`${modelLabel(model)} deleted`);
      router.push("/models");
    } catch (error) {
      toast.error("The model could not be deleted", { description: describeError(error) });
    }
  }

  return (
    <>
      <Button variant="secondary" size="sm" onClick={() => setOpen(true)}>
        <Trash2 aria-hidden />
        Delete model
      </Button>
      <ConfirmationDialog
        open={open}
        onOpenChange={setOpen}
        title={`Delete ${modelLabel(model)}?`}
        description="Its file is removed and it can no longer make predictions. Other versions are kept."
        confirmLabel="Delete model"
        destructive
        onConfirm={confirm}
      />
    </>
  );
}

function Section({
  title,
  id,
  children,
}: {
  title: string;
  id: string;
  children: React.ReactNode;
}) {
  return (
    <section aria-labelledby={id} className="grid content-start gap-4">
      <h2 id={id} className="text-lg font-semibold text-fg">
        {title}
      </h2>
      {children}
    </section>
  );
}

export function ModelView({ modelId }: { modelId: string }) {
  const query = useModel(modelId);

  if (query.isPending) {
    return (
      <div role="status" aria-label="Loading model" className="grid gap-4">
        <Skeleton className="h-4 w-24" />
        <Skeleton className="h-8 w-72" />
        <Skeleton className="h-40" />
      </div>
    );
  }
  if (query.isError) {
    const missing = query.error instanceof ApiError && query.error.status === 404;
    return missing ? (
      <EmptyState
        icon={Boxes}
        headingLevel={1}
        title="Model not found"
        description="It may have been deleted, or the link is wrong."
        action={
          <Button asChild variant="secondary">
            <Link href="/models">All models</Link>
          </Button>
        }
      />
    ) : (
      <ErrorState error={query.error} onRetry={() => query.refetch()} retrying={query.isFetching} />
    );
  }

  const model = query.data;
  return (
    <div className="grid gap-10">
      <div className="grid gap-3">
        <BackLink />
        <PageHeader
          title={modelLabel(model)}
          description={`${model.algorithm} predicting ${model.target_column} (${PROBLEM_LABEL[model.problem_type].toLowerCase()}), trained ${formatDate(model.created_at)}.`}
          actions={<DeleteModel model={model} />}
        />
      </div>

      <div className="grid gap-10 lg:grid-cols-2">
        <Section title="Metrics" id="model-metrics">
          <dl className="grid overflow-hidden rounded-xl border border-border bg-surface">
            {model.metrics.map((metric) => (
              <div
                key={metric.name}
                className="flex items-baseline justify-between gap-4 border-b border-border px-5 py-3 last:border-b-0"
              >
                <dt className="grid">
                  <span className="text-fg">{metric.name}</span>
                  <span className="text-sm text-fg-muted">
                    {metric.higher_is_better ? "Higher is better" : "Lower is better"}
                  </span>
                </dt>
                <dd className="type-display text-md font-semibold text-fg tabular">
                  {formatNumber(metric.value)}
                </dd>
              </div>
            ))}
          </dl>
        </Section>

        <Section title="Training" id="model-training">
          <dl className="grid gap-3">
            <div className="grid gap-0.5">
              <dt className="text-sm text-fg-muted">Data</dt>
              <dd className="text-fg">
                {model.dataset_name}, version {model.dataset_version_number}, in{" "}
                {model.project_name}
              </dd>
            </div>
            <div className="grid gap-0.5">
              <dt className="text-sm text-fg-muted">Training rows</dt>
              <dd className="text-fg tabular">{formatInteger(model.training_rows)}</dd>
            </div>
            {model.classes.length > 0 ? (
              <div className="grid gap-0.5">
                <dt className="text-sm text-fg-muted">Classes it can predict</dt>
                <dd className="text-fg">{model.classes.join(", ")}</dd>
              </div>
            ) : null}
            <div className="grid gap-0.5">
              <dt className="text-sm text-fg-muted">Analysis</dt>
              <dd>
                {model.analysis_id ? (
                  <Link
                    href={`/analyses/${model.analysis_id}`}
                    className="text-primary hover:underline"
                  >
                    Open the training analysis
                  </Link>
                ) : (
                  <span className="text-fg-muted">The training analysis was deleted.</span>
                )}
              </dd>
            </div>
          </dl>
          <div className="grid gap-2">
            <h3 className="text-sm font-medium text-fg">Columns used</h3>
            <ul className="grid gap-1" aria-label="Columns used">
              {model.input_schema.map((column) => (
                <li key={column.name} className="flex justify-between gap-4 text-fg">
                  <span className="truncate">{column.name}</span>
                  <span className="text-fg-muted">{TYPE_TEXT[column.type]}</span>
                </li>
              ))}
            </ul>
          </div>
        </Section>
      </div>

      <div className="grid gap-10 border-t border-border pt-8 lg:grid-cols-2">
        <Section title="Predict one row" id="predict-one">
          <PredictionForm model={model} />
        </Section>
        <Section title="Predict a file" id="predict-file">
          <BatchPrediction model={model} />
        </Section>
      </div>
    </div>
  );
}
