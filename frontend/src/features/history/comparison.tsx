"use client";

/**
 * Duas análises lado a lado: quem são e os números dos seus relatórios.
 * Os valores são os fatos calculados pelo servidor; só os alinhamos.
 */
import Link from "next/link";

import { ErrorState } from "@/components/states/error-state";
import { LoadingState } from "@/components/states/loading-state";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { useAnalysis, type AnalysisDetail } from "@/features/analyses/api";
import { AnalysisStatusBadge, TYPE_LABEL } from "@/features/analyses/labels";
import { valueText } from "@/features/analyses/result-table";
import { cn } from "@/lib/cn";

import { compareReports, sameValue } from "./compare";
import { useI18n } from "@/i18n";

function Side({ analysis, label }: { analysis: AnalysisDetail; label: string }) {
  const { t, fmt } = useI18n();
  return (
    <div className="grid content-start gap-1">
      <span className="text-sm text-fg-muted">{label}</span>
      <Link
        href={`/analyses/${analysis.id}`}
        className="font-medium text-fg hover:text-primary hover:underline"
      >
        {t(TYPE_LABEL[analysis.analysis_type])}
      </Link>
      <span className="text-sm text-fg-muted">
        {analysis.dataset_name}, {analysis.project_name}, {fmt.formatDate(analysis.created_at)}
      </span>
      <span>
        <AnalysisStatusBadge status={analysis.status} />
      </span>
      {analysis.report ? null : (
        <span className="text-sm text-fg-muted">{t("This analysis has no report yet.")}</span>
      )}
    </div>
  );
}

export function Comparison({ leftId, rightId }: { leftId: string; rightId: string }) {
  const i18n = useI18n();
  const { t } = i18n;
  const left = useAnalysis(leftId);
  const right = useAnalysis(rightId);

  if (left.isPending || right.isPending)
    return <LoadingState label={t("Loading comparison")} rows={3} />;
  if (left.isError || right.isError) {
    return (
      <ErrorState
        error={left.error ?? right.error}
        onRetry={() => {
          void left.refetch();
          void right.refetch();
        }}
        retrying={left.isFetching || right.isFetching}
      />
    );
  }

  const rows = compareReports(left.data.report, right.data.report);

  return (
    <div className="grid gap-5 rounded-xl border border-border bg-surface p-5">
      <div className="grid gap-5 sm:grid-cols-2">
        <Side analysis={left.data} label={t("First")} />
        <Side analysis={right.data} label={t("Second")} />
      </div>

      {rows.length === 0 ? (
        <p className="text-fg-muted">
          {t("Neither analysis has computed results to compare yet.")}
        </p>
      ) : (
        <Table>
          <TableHeader>
            <TableRow className="hover:bg-transparent">
              <TableHead>{t("Result")}</TableHead>
              <TableHead className="text-right">{t("First")}</TableHead>
              <TableHead className="text-right">{t("Second")}</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {rows.map((row) => {
              const same = sameValue(row);
              return (
                <TableRow key={`${row.task}-${row.label}`}>
                  <TableCell>
                    <span className="block text-fg">{row.label}</span>
                    <span className="block text-sm text-fg-muted">{row.task}</span>
                  </TableCell>
                  {[row.left, row.right].map((value, index) => (
                    <TableCell
                      key={index}
                      className={cn(
                        "text-right tabular",
                        // Ausente não é um valor diferente: fica discreto, sem negrito.
                        same || value === undefined ? "text-fg-muted" : "font-semibold text-fg",
                      )}
                    >
                      {value === undefined ? t("Not in this report") : valueText(value, i18n)}
                    </TableCell>
                  ))}
                </TableRow>
              );
            })}
          </TableBody>
        </Table>
      )}
      {rows.length > 0 ? (
        <p className="text-sm text-fg-muted">
          {t("Values that differ are in bold. Equal values are dimmed.")}
        </p>
      ) : null}
    </div>
  );
}
