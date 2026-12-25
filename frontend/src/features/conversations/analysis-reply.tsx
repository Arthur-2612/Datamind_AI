"use client";

/**
 * A "resposta" a uma mensagem: o cartão da análise que ela iniciou.
 *
 * Não há texto livre do modelo aqui: o cartão mostra o status, quantas etapas
 * terminaram e o relatório (resumo conferido ou os números calculados).
 */
import { ListTree } from "lucide-react";
import Link from "next/link";

import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { isActive, useAnalysis } from "@/features/analyses/api";
import { AnalysisStatusBadge, TYPE_LABEL } from "@/features/analyses/labels";
import { valueText } from "@/features/analyses/result-table";
import { cn } from "@/lib/cn";
import { useI18n } from "@/i18n";

const MAX_FACTS = 4;

export function AnalysisReply({
  analysisId,
  selected,
  onShowSteps,
}: {
  analysisId: string;
  selected: boolean;
  onShowSteps: () => void;
}) {
  const i18n = useI18n();
  const { t } = i18n;
  const analysis = useAnalysis(analysisId);

  if (analysis.isPending) return <Skeleton className="h-24" />;
  if (analysis.isError) {
    return (
      <p className="rounded-xl bg-surface px-4 py-3 text-sm text-fg-muted">
        {t("The analysis for this message could not be loaded.")}
      </p>
    );
  }

  const data = analysis.data;
  const finished = data.tasks.filter((t) => t.status !== "pending" && t.status !== "running");
  // Os primeiros números dos destaques: são fatos calculados pelo Python.
  // Etapas diferentes podem repetir um rótulo (ex.: "Rows"); mostramos só o primeiro.
  const seen = new Set<string>();
  const facts = (data.report?.highlights ?? [])
    .flatMap((h) => h.facts)
    .filter((fact) => !seen.has(fact.label) && seen.add(fact.label))
    .slice(0, MAX_FACTS);

  return (
    <article
      aria-label={t("{analysis} of {dataset}", {
        analysis: t(TYPE_LABEL[data.analysis_type]),
        dataset: data.dataset_name,
      })}
      className={cn(
        "grid gap-3 rounded-xl border-2 bg-surface p-5",
        selected ? "border-primary" : "border-transparent",
      )}
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="type-display text-md text-fg">
          {t(TYPE_LABEL[data.analysis_type])}
          <span className="font-sans text-base font-normal tracking-normal text-fg-muted">
            {" "}
            {t("of")} {data.dataset_name}
          </span>
        </p>
        <AnalysisStatusBadge status={data.status} />
      </div>

      {data.tasks.length > 0 ? (
        <p className="text-sm text-fg-muted tabular">
          {finished.length} {t("of")} {data.tasks.length} {t("steps finished")}
        </p>
      ) : isActive(data) ? (
        <p className="text-sm text-fg-muted">{t("Preparing the plan…")}</p>
      ) : null}

      {data.status === "failed" && data.error_message ? (
        <p className="text-sm text-danger">{data.error_message}</p>
      ) : null}

      {data.report?.summary ? (
        <p className="line-clamp-4 max-w-[65ch] whitespace-pre-line text-fg">
          {data.report.summary}
        </p>
      ) : facts.length > 0 ? (
        <dl className="flex flex-wrap gap-x-6 gap-y-2">
          {facts.map((fact, index) => (
            <div key={`${fact.label}-${index}`} className="grid gap-0.5">
              <dt className="text-sm text-fg-muted">{fact.label}</dt>
              <dd className="type-display text-md text-fg tabular">
                {valueText(fact.value, i18n)}
              </dd>
            </div>
          ))}
        </dl>
      ) : null}

      <div className="flex flex-wrap gap-2">
        <Button size="sm" variant="secondary" onClick={onShowSteps} aria-pressed={selected}>
          <ListTree aria-hidden />
          {t("Show steps")}
        </Button>
        <Button size="sm" variant="ghost" asChild>
          <Link href={`/analyses/${data.id}`}>{t("Open full analysis")}</Link>
        </Button>
      </div>
    </article>
  );
}
