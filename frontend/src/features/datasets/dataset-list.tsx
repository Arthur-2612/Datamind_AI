"use client";

import Link from "next/link";

import { Badge } from "@/components/ui/badge";
import { Spinner } from "@/components/ui/spinner";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import type { I18n } from "@/i18n";
import type { MessageKey } from "@/i18n";

import type { Dataset } from "./api";
import { useI18n } from "@/i18n";

const STATUS_LABEL = {
  uploaded: "Waiting",
  processing: "Processing",
  ready: "Ready",
  failed: "Failed",
} satisfies Record<Dataset["status"], MessageKey>;

export function DatasetStatusBadge({ status }: { status: Dataset["status"] }) {
  const { t } = useI18n();
  if (status === "ready") return <Badge tone="success">{t(STATUS_LABEL.ready)}</Badge>;
  if (status === "failed") return <Badge tone="danger">{t(STATUS_LABEL.failed)}</Badge>;
  return (
    <Badge tone="info">
      <Spinner className="size-3" />
      {t(STATUS_LABEL[status])}
    </Badge>
  );
}

/** Tamanho em linhas × colunas, ou um traço enquanto ainda não foi calculado. */
export function datasetShape(
  dataset: Pick<Dataset, "row_count" | "column_count">,
  fmt: I18n["fmt"],
): string {
  if (dataset.row_count === null || dataset.column_count === null) return "—";
  return `${fmt.formatInteger(dataset.row_count)} × ${fmt.formatInteger(dataset.column_count)}`;
}

interface DatasetListProps {
  datasets: readonly Dataset[];
  /** Mostra a coluna "Project" (útil na lista com todos os projetos). */
  showProject?: boolean;
}

export function DatasetList({ datasets, showProject = false }: DatasetListProps) {
  const { t, fmt } = useI18n();
  return (
    <Table>
      <TableHeader>
        <TableRow className="hover:bg-transparent">
          <TableHead>{t("File")}</TableHead>
          {showProject ? <TableHead>{t("Project")}</TableHead> : null}
          <TableHead>{t("Status")}</TableHead>
          <TableHead className="text-right">{t("Rows × columns")}</TableHead>
          <TableHead className="text-right">{t("Size")}</TableHead>
          <TableHead className="text-right">{t("Uploaded")}</TableHead>
        </TableRow>
      </TableHeader>
      <TableBody>
        {datasets.map((dataset) => (
          <TableRow key={dataset.id}>
            <TableCell className="max-w-72">
              <Link
                href={`/datasets/${dataset.id}`}
                className="block truncate font-medium text-fg hover:text-primary hover:underline"
              >
                {dataset.original_filename}
              </Link>
              {dataset.status === "failed" && dataset.error_message ? (
                <p className="truncate text-sm text-danger">{dataset.error_message}</p>
              ) : null}
            </TableCell>
            {showProject ? (
              <TableCell className="max-w-48 truncate text-fg-muted">
                <Link href={`/projects/${dataset.project_id}`} className="hover:underline">
                  {dataset.project_name}
                </Link>
              </TableCell>
            ) : null}
            <TableCell>
              <DatasetStatusBadge status={dataset.status} />
            </TableCell>
            <TableCell className="text-right tabular">{datasetShape(dataset, fmt)}</TableCell>
            <TableCell className="text-right text-fg-muted tabular">
              {fmt.formatBytes(dataset.file_size)}
            </TableCell>
            <TableCell className="text-right whitespace-nowrap text-fg-muted">
              {fmt.formatRelativeTime(dataset.created_at)}
            </TableCell>
          </TableRow>
        ))}
      </TableBody>
    </Table>
  );
}
