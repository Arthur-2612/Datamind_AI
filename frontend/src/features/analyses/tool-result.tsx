/**
 * Mostra o resultado de uma ferramenta: fatos (rótulo e valor), gráficos,
 * tabelas e notas.
 *
 * Todas as ferramentas devolvem esse mesmo formato, então um único componente
 * serve para qualquer tarefa. Os números vêm prontos do Python; aqui só
 * formatamos para leitura, nunca recalculamos.
 */
import type { ReactNode } from "react";

import type { ToolResult } from "./api";
import { ChartView } from "./chart-view";
import { ResultTable, valueText } from "./result-table";

export { numericColumnIndexes, valueText } from "./result-table";

export function ToolResultView({
  result,
  tableAction,
}: {
  result: ToolResult;
  /** Algo ao lado do título de cada tabela (o relatório põe o download em CSV). */
  tableAction?: (index: number, title: string) => ReactNode;
}) {
  const facts = result.facts ?? [];
  const tables = result.tables ?? [];
  const charts = result.charts ?? [];
  const notes = result.notes ?? [];

  return (
    <div className="grid gap-5">
      {facts.length > 0 ? (
        <dl className="flex flex-wrap gap-x-10 gap-y-3">
          {facts.map((fact) => (
            <div key={fact.label} className="grid gap-0.5">
              <dt className="text-sm text-fg-muted">{fact.label}</dt>
              <dd className="text-lg font-semibold text-fg tabular">{valueText(fact.value)}</dd>
            </div>
          ))}
        </dl>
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
            <p className="text-sm text-fg-muted">No rows.</p>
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
