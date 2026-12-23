"use client";

import Link from "next/link";

import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";

import type { Analysis } from "./api";
import { AnalysisStatusBadge, TYPE_LABEL } from "./labels";
import { useI18n } from "@/i18n";

interface AnalysisListProps {
  analyses: readonly Analysis[];
  /** Mostra a coluna "Dataset" (útil na lista geral). */
  showDataset?: boolean;
}

export function AnalysisList({ analyses, showDataset = false }: AnalysisListProps) {
  const { t, fmt } = useI18n();
  return (
    <Table>
      <TableHeader>
        <TableRow className="hover:bg-transparent">
          <TableHead>{t("Analysis")}</TableHead>
          {showDataset ? <TableHead>{t("Dataset")}</TableHead> : null}
          <TableHead>{t("Status")}</TableHead>
          <TableHead className="text-right">{t("Started")}</TableHead>
        </TableRow>
      </TableHeader>
      <TableBody>
        {analyses.map((analysis) => (
          <TableRow key={analysis.id}>
            <TableCell className="max-w-96">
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
            {showDataset ? (
              <TableCell className="max-w-56 truncate text-fg-muted">
                <Link href={`/datasets/${analysis.dataset_id}`} className="hover:underline">
                  {analysis.dataset_name}
                </Link>
              </TableCell>
            ) : null}
            <TableCell>
              <AnalysisStatusBadge status={analysis.status} />
            </TableCell>
            <TableCell className="text-right whitespace-nowrap text-fg-muted">
              {fmt.formatRelativeTime(analysis.created_at)}
            </TableCell>
          </TableRow>
        ))}
      </TableBody>
    </Table>
  );
}
