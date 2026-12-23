"use client";

import { ChevronLeft, ChevronRight } from "lucide-react";
import { useState } from "react";

import { ErrorState } from "@/components/states/error-state";
import { LoadingState } from "@/components/states/loading-state";
import { Button } from "@/components/ui/button";
import { FormField } from "@/components/ui/form-field";
import { Select } from "@/components/ui/select";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { cn } from "@/lib/cn";

import {
  useDatasetPreview,
  useDatasetVersion,
  type DatasetProfile,
  type DatasetVersion,
} from "./api";
import { useI18n } from "@/i18n";

export const PAGE_SIZE = 50;

// Datas sem horário chegam como "2026-01-10T00:00:00"; mostramos só "2026-01-10".
const MIDNIGHT = /^(\d{4}-\d{2}-\d{2})T00:00:00$/;

/** Valor de uma célula como texto. Vazio (null) aparece como um traço apagado. */
export function cellText(value: unknown): string | null {
  if (value === null || value === undefined) return null;
  if (typeof value === "string") return MIDNIGHT.exec(value)?.[1] ?? value;
  return typeof value === "object" ? JSON.stringify(value) : String(value);
}

function Cell({ value }: { value: unknown }) {
  const text = cellText(value);
  return text === null ? <span className="text-fg-faint">—</span> : <>{text}</>;
}

function numericOf(profile: DatasetProfile | null | undefined): Set<string> {
  return new Set(profile?.columns.filter((c) => c.kind === "numeric").map((c) => c.name));
}

/**
 * Aba "Rows": as linhas da versão atual ou de outra versão pronta. Com uma
 * versão só, não há o que escolher e o seletor nem aparece.
 */
export function RowsTab({
  datasetId,
  currentProfile,
  versions,
}: {
  datasetId: string;
  currentProfile: DatasetProfile;
  /** Versões prontas, da mais nova (a atual) para a mais antiga. */
  versions: readonly DatasetVersion[];
}) {
  const { t } = useI18n();
  const [chosen, setChosen] = useState<number | null>(null);
  const current = versions[0]?.version_number;
  // Uma versão antiga tem as próprias colunas; o perfil dela diz quais são números.
  const older = chosen !== null && chosen !== current ? chosen : null;
  const detail = useDatasetVersion(datasetId, older);
  const numeric = older ? numericOf(detail.data?.profile) : numericOf(currentProfile);

  return (
    <div className="grid gap-4">
      {versions.length > 1 ? (
        <FormField label={t("Show version")} className="max-w-xs">
          {(control) => (
            <Select
              {...control}
              value={chosen ?? current ?? ""}
              onChange={(event) => setChosen(Number(event.target.value))}
            >
              {versions.map((v, i) => (
                <option key={v.id} value={v.version_number}>
                  {t("Version")} {v.version_number}
                  {i === 0 ? ` (${t("current")})` : ""}
                </option>
              ))}
            </Select>
          )}
        </FormField>
      ) : null}
      {/* A chave volta para a primeira página ao trocar de versão. */}
      <PreviewTable
        key={older ?? "current"}
        datasetId={datasetId}
        version={older ?? undefined}
        numericColumns={numeric}
      />
    </div>
  );
}

interface PreviewTableProps {
  datasetId: string;
  /** Número da versão; sem ele, a atual. */
  version?: number | undefined;
  /** Colunas numéricas ficam alinhadas à direita, como em uma planilha. */
  numericColumns: ReadonlySet<string>;
}

export function PreviewTable({ datasetId, version, numericColumns }: PreviewTableProps) {
  const { t, fmt } = useI18n();
  const [page, setPage] = useState(0);
  const preview = useDatasetPreview(datasetId, page * PAGE_SIZE, PAGE_SIZE, true, version);

  if (preview.isPending) return <LoadingState label={t("Loading rows")} rows={6} />;
  if (preview.isError) {
    return (
      <ErrorState
        error={preview.error}
        onRetry={() => preview.refetch()}
        retrying={preview.isFetching}
      />
    );
  }

  const { columns, rows, offset, total_rows: total } = preview.data;
  const lastPage = Math.max(Math.ceil(total / PAGE_SIZE) - 1, 0);
  const first = total === 0 ? 0 : offset + 1;
  const last = offset + rows.length;

  return (
    <div className="grid gap-3">
      <div
        aria-busy={preview.isPlaceholderData}
        className={cn("transition-opacity", preview.isPlaceholderData && "opacity-60")}
      >
        <Table>
          <TableHeader>
            <TableRow className="hover:bg-transparent">
              {/* Número da linha no arquivo (começando em 1). */}
              <TableHead className="w-12 text-right">#</TableHead>
              {columns.map((name) => (
                <TableHead key={name} className={cn(numericColumns.has(name) && "text-right")}>
                  {name}
                </TableHead>
              ))}
            </TableRow>
          </TableHeader>
          <TableBody>
            {rows.map((row, i) => (
              <TableRow key={offset + i}>
                <TableCell className="text-right text-fg-muted tabular">{offset + i + 1}</TableCell>
                {row.map((value, j) => (
                  <TableCell
                    key={j}
                    className={cn(
                      "max-w-64 truncate whitespace-nowrap",
                      numericColumns.has(columns[j] ?? "") && "text-right tabular",
                    )}
                  >
                    <Cell value={value} />
                  </TableCell>
                ))}
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </div>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-sm text-fg-muted tabular" aria-live="polite">
          {t("Rows")} {fmt.formatInteger(first)}–{fmt.formatInteger(last)} {t("of")}{" "}
          {fmt.formatInteger(total)}
        </p>
        <div className="flex gap-2">
          <Button
            variant="secondary"
            size="sm"
            disabled={page === 0}
            onClick={() => setPage((p) => p - 1)}
          >
            <ChevronLeft aria-hidden />
            {t("Previous")}
          </Button>
          <Button
            variant="secondary"
            size="sm"
            disabled={page >= lastPage}
            onClick={() => setPage((p) => p + 1)}
          >
            {t("Next")}
            <ChevronRight aria-hidden />
          </Button>
        </div>
      </div>
    </div>
  );
}
