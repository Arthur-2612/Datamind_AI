"use client";

/**
 * Mostra o resultado de uma ferramenta: fatos (rótulo e valor), gráficos,
 * tabelas e notas.
 *
 * Todas as ferramentas devolvem esse mesmo formato, então um único componente
 * serve para qualquer tarefa. Os números vêm prontos do Python; aqui só
 * formatamos para leitura, nunca recalculamos.
 */
import type { ReactNode } from "react";

import { StatList } from "@/components/ui/stat-list";

import type { ToolResult } from "./api";
import { ChartView } from "./chart-view";
import { ResultTable, valueText } from "./result-table";
import { useI18n } from "@/i18n";

export { numericColumnIndexes, valueText } from "./result-table";

export function ToolResultView({
  result,
  tableAction,
}: {
  result: ToolResult;
  /** Algo ao lado do título de cada tabela (o relatório põe o download em CSV). */
  tableAction?: (index: number, title: string) => ReactNode;
}) {
  const i18n = useI18n();
  const { t } = i18n;
  const facts = result.facts ?? [];
  const tables = result.tables ?? [];
  const charts = result.charts ?? [];
  const notes = result.notes ?? [];

  return (
    <div className="grid gap-5">
      {facts.length > 0 ? (
        <StatList
          stats={facts.map((fact) => ({ label: fact.label, value: valueText(fact.value, i18n) }))}
        />
      ) : null}

      {charts.length > 0 ? (
        <div className="grid gap-5 xl:grid-cols-2">
          {charts.map((chart, index) => (
            <ChartView key={`${chart.title}-${index}`} chart={chart} />
          ))}
        </div>
      ) : null}

      {tables.map((table, index) => (
        <figure key={`${table.title}-${index}`} className="grid gap-2">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <figcaption className="text-sm font-medium text-fg">{table.title}</figcaption>
            {tableAction?.(index, table.title)}
          </div>
          {table.rows.length === 0 ? (
            <p className="text-sm text-fg-muted">{t("No rows.")}</p>
          ) : (
            <ResultTable columns={table.columns} rows={table.rows} />
          )}
        </figure>
      ))}

      {notes.length > 0 ? (
        <ul className="grid list-disc gap-1 pl-5 text-fg-muted">
          {notes.map((note) => (
            <li key={note}>{note}</li>
          ))}
        </ul>
      ) : null}
    </div>
  );
}
