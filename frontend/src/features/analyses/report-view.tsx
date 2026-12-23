"use client";

/**
 * Relatório no topo da análise: o resumo executivo (quando há LLM) e os
 * principais números de cada etapa.
 *
 * O resumo só chega aqui se o servidor conferiu cada número dele contra os
 * resultados; os destaques são os próprios fatos calculados pelo Python.
 */
import { CircleAlert, FileText, ShieldCheck } from "lucide-react";
import { SectionHeading } from "@/components/layout/section-heading";

import type { AnalysisDetail } from "./api";
import { AGENT_LABEL } from "./labels";
import { valueText } from "./result-table";
import { useI18n } from "@/i18n";

type Report = NonNullable<AnalysisDetail["report"]>;

export function ReportView({ report, model }: { report: Report; model: string | null }) {
  const i18n = useI18n();
  const { t, tx } = i18n;
  const highlights = report.highlights ?? [];
  const problems = report.problems ?? [];

  return (
    <section aria-labelledby="report-heading" className="grid gap-5">
      <SectionHeading id="report-heading" icon={FileText}>
        {t("Report")}
      </SectionHeading>

      {report.summary ? (
        <div className="grid gap-2 border-l-2 border-primary pl-5">
          <p className="max-w-[70ch] text-md leading-relaxed whitespace-pre-line text-fg">
            {report.summary}
          </p>
          <p className="flex items-center gap-1.5 text-sm text-fg-muted">
            <ShieldCheck aria-hidden className="size-3.5" />
            {t("Written by")} {model ?? t("the AI")}
            {t(". Every number was checked against the results.")}
          </p>
        </div>
      ) : model && report.summary_note ? (
        // Sem modelo, o aviso do topo da página já explica a falta de texto.
        <p className="text-fg-muted">{report.summary_note}</p>
      ) : null}

      {highlights.length > 0 ? (
        <dl className="grid overflow-hidden rounded-xl border border-border bg-surface">
          {highlights.map((item, index) => (
            <div
              key={`${item.task}-${index}`}
              className="grid gap-x-8 gap-y-2 border-b border-border px-5 py-4 last:border-b-0 md:grid-cols-[minmax(12rem,16rem)_1fr]"
            >
              <dt className="grid content-start gap-0.5">
                <span className="font-medium text-fg">{item.task}</span>
                <span className="text-sm text-fg-muted">
                  {tx(AGENT_LABEL[item.agent] ?? item.agent)}
                </span>
              </dt>
              <dd className="flex flex-wrap gap-x-8 gap-y-2">
                {item.facts.map((fact) => (
                  <span key={fact.label} className="grid gap-0.5">
                    <span className="text-sm text-fg-muted">{fact.label}</span>
                    <span className="type-display text-md font-semibold text-fg tabular">
                      {valueText(fact.value, i18n)}
                    </span>
                  </span>
                ))}
              </dd>
            </div>
          ))}
        </dl>
      ) : null}

      {problems.length > 0 ? (
        <div className="grid gap-2 rounded-xl border border-warning/40 bg-warning-subtle px-5 py-4">
          <p className="flex items-center gap-2 font-medium text-fg">
            <CircleAlert aria-hidden className="size-4 text-warning" />
            {t("Steps without results")}
          </p>
          <ul className="grid list-disc gap-1 pl-6 text-fg">
            {problems.map((problem) => (
              <li key={problem}>{problem}</li>
            ))}
          </ul>
        </div>
      ) : null}
    </section>
  );
}
