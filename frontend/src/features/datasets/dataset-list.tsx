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
import { formatBytes, formatInteger, formatRelativeTime } from "@/lib/format";

import type { Dataset } from "./api";

const STATUS_LABEL: Record<Dataset["status"], string> = {
  uploaded: "Waiting",
  processing: "Processing",
  ready: "Ready",
  failed: "Failed",
};

export function DatasetStatusBadge({ status }: { status: Dataset["status"] }) {
  if (status === "ready") return <Badge tone="success">{STATUS_LABEL.ready}</Badge>;
  if (status === "failed") return <Badge tone="danger">{STATUS_LABEL.failed}</Badge>;
  return (
    <Badge tone="info">
      <Spinner className="size-3" />
      {STATUS_LABEL[status]}
    </Badge>
  );
}

/** Tamanho em linhas × colunas, ou um traço enquanto ainda não foi calculado. */
export function datasetShape(dataset: Pick<Dataset, "row_count" | "column_count">): string {
  if (dataset.row_count === null || dataset.column_count === null) return "—";
  return `${formatInteger(dataset.row_count)} × ${formatInteger(dataset.column_count)}`;
}

interface DatasetListProps {
  datasets: readonly Dataset[];
  /** Mostra a coluna "Project" (útil na lista com todos os projetos). */
  showProject?: boolean;
}

export function DatasetList({ datasets, showProject = false }: DatasetListProps) {
  return (
    <Table>
      <TableHeader>
        <TableRow className="hover:bg-transparent">
          <TableHead>File</TableHead>
          {showProject ? <TableHead>Project</TableHead> : null}
          <TableHead>Status</TableHead>
          <TableHead className="text-right">Rows × columns</TableHead>
          <TableHead className="text-right">Size</TableHead>
          <TableHead className="text-right">Uploaded</TableHead>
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
            <TableCell className="text-right tabular">{datasetShape(dataset)}</TableCell>
            <TableCell className="text-right text-fg-muted tabular">
              {formatBytes(dataset.file_size)}
            </TableCell>
            <TableCell className="text-right whitespace-nowrap text-fg-muted">
              {formatRelativeTime(dataset.created_at)}
            </TableCell>
          </TableRow>
        ))}
      </TableBody>
    </Table>
  );
}
