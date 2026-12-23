"use client";

/**
 * Página de um modelo (ModelCard, ADR-0018): de onde ele veio, as métricas
 * calculadas no treino, as colunas que ele usa e as previsões.
 */
import {
  ArrowLeft,
  Boxes,
  FileSpreadsheet,
  Gauge,
  GraduationCap,
  Trash2,
  Wand2,
  type LucideIcon,
} from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";

import { SectionHeading } from "@/components/layout/section-heading";
import { PageHeader } from "@/components/layout/page-header";
import { ConfirmationDialog } from "@/components/states/confirmation-dialog";
import { EmptyState } from "@/components/states/empty-state";
import { describeError, ErrorState } from "@/components/states/error-state";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { toast } from "@/components/ui/toaster";
import { ApiError } from "@/services/api-client";

import { PROBLEM_LABEL, useDeleteModel, useModel, type InputColumn, type Model } from "./api";
import { BatchPrediction } from "./batch-prediction";
import { modelLabel } from "./model-comparison";
import { PredictionForm } from "./prediction-form";
import { useI18n } from "@/i18n";
import type { MessageKey } from "@/i18n";

const TYPE_TEXT = {
  number: "Number",
  boolean: "Yes or no",
  category: "Category",
} satisfies Record<InputColumn["type"], MessageKey>;

function BackLink() {
  const { t } = useI18n();
  return (
    <Link
      href="/models"
      className="inline-flex items-center gap-1.5 text-sm text-fg-muted hover:text-fg"
    >
      <ArrowLeft aria-hidden className="size-4" />
      {t("Models")}
    </Link>
  );
}

function DeleteModel({ model }: { model: Model }) {
  const { t } = useI18n();
  const [open, setOpen] = useState(false);
  const remove = useDeleteModel();
  const router = useRouter();

  async function confirm() {
    try {
      await remove.mutateAsync(model.id);
      toast.success(t("{name} deleted", { name: modelLabel(model) }));
      router.push("/models");
    } catch (error) {
      toast.error(t("The model could not be deleted"), { description: describeError(error, t) });
    }
  }

  return (
    <>
      <Button variant="secondary" size="sm" onClick={() => setOpen(true)}>
        <Trash2 aria-hidden />
        {t("Delete model")}
      </Button>
      <ConfirmationDialog
        open={open}
        onOpenChange={setOpen}
        title={t("Delete {name}?", { name: modelLabel(model) })}
        description={t(
          "Its file is removed and it can no longer make predictions. Other versions are kept.",
        )}
        confirmLabel={t("Delete model")}
        destructive
        onConfirm={confirm}
      />
    </>
  );
}

function Section({
  title,
  icon,
  id,
  children,
}: {
  title: string;
  icon: LucideIcon;
  id: string;
  children: React.ReactNode;
}) {
  return (
    <section aria-labelledby={id} className="grid content-start gap-4">
      <SectionHeading id={id} icon={icon}>
        {title}
      </SectionHeading>
      {children}
    </section>
  );
}

export function ModelView({ modelId }: { modelId: string }) {
  const { t, fmt } = useI18n();
  const query = useModel(modelId);

  if (query.isPending) {
    return (
      <div role="status" aria-label={t("Loading model")} className="grid gap-4">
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
        title={t("Model not found")}
        description={t("It may have been deleted, or the link is wrong.")}
        action={
          <Button asChild variant="secondary">
            <Link href="/models">{t("All models")}</Link>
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
          description={t("{algorithm} predicting {target} ({problem}), trained {date}.", {
            algorithm: model.algorithm,
            target: model.target_column,
            problem: t(PROBLEM_LABEL[model.problem_type]).toLowerCase(),
            date: fmt.formatDate(model.created_at),
          })}
          actions={<DeleteModel model={model} />}
        />
      </div>

      <div className="grid gap-10 lg:grid-cols-2">
        <Section title={t("Metrics")} icon={Gauge} id="model-metrics">
          <dl className="grid overflow-hidden rounded-xl border border-border bg-surface">
            {model.metrics.map((metric) => (
              <div
                key={metric.name}
                className="flex items-baseline justify-between gap-4 border-b border-border px-5 py-3 last:border-b-0"
              >
                <dt className="grid">
                  <span className="text-fg">{metric.name}</span>
                  <span className="text-sm text-fg-muted">
                    {metric.higher_is_better ? t("Higher is better") : t("Lower is better")}
                  </span>
                </dt>
                <dd className="type-display text-md font-semibold text-fg tabular">
                  {fmt.formatNumber(metric.value)}
                </dd>
              </div>
            ))}
          </dl>
        </Section>

        <Section title={t("Training")} icon={GraduationCap} id="model-training">
          <dl className="grid gap-3">
            <div className="grid gap-0.5">
              <dt className="text-sm text-fg-muted">{t("Data")}</dt>
              <dd className="text-fg">
                {model.dataset_name}
                {t(", version")} {model.dataset_version_number}
                {t(", in")} {model.project_name}
              </dd>
            </div>
            <div className="grid gap-0.5">
              <dt className="text-sm text-fg-muted">{t("Training rows")}</dt>
              <dd className="text-fg tabular">{fmt.formatInteger(model.training_rows)}</dd>
            </div>
            {model.classes.length > 0 ? (
              <div className="grid gap-0.5">
                <dt className="text-sm text-fg-muted">{t("Classes it can predict")}</dt>
                <dd className="text-fg">{model.classes.join(", ")}</dd>
              </div>
            ) : null}
            <div className="grid gap-0.5">
              <dt className="text-sm text-fg-muted">{t("Analysis")}</dt>
              <dd>
                {model.analysis_id ? (
                  <Link
                    href={`/analyses/${model.analysis_id}`}
                    className="text-primary hover:underline"
                  >
                    {t("Open the training analysis")}
                  </Link>
                ) : (
                  <span className="text-fg-muted">{t("The training analysis was deleted.")}</span>
                )}
              </dd>
            </div>
          </dl>
          <div className="grid gap-2">
            <h3 className="text-sm font-medium text-fg">{t("Columns used")}</h3>
            <ul className="grid gap-1" aria-label={t("Columns used")}>
              {model.input_schema.map((column) => (
                <li key={column.name} className="flex justify-between gap-4 text-fg">
                  <span className="truncate">{column.name}</span>
                  <span className="text-fg-muted">{t(TYPE_TEXT[column.type])}</span>
                </li>
              ))}
            </ul>
          </div>
        </Section>
      </div>

      <div className="grid gap-10 border-t border-border pt-8 lg:grid-cols-2">
        <Section title={t("Predict one row")} icon={Wand2} id="predict-one">
          <PredictionForm model={model} />
        </Section>
        <Section title={t("Predict a file")} icon={FileSpreadsheet} id="predict-file">
          <BatchPrediction model={model} />
        </Section>
      </div>
    </div>
  );
}
