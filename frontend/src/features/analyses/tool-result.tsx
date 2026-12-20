/**
 * Mostra o resultado de uma ferramenta: fatos (rótulo e valor), tabelas e notas.
 *
 * Todas as ferramentas devolvem esse mesmo formato, então um único componente
 * serve para qualquer tarefa. Os números vêm prontos do Python; aqui só
 * formatamos para leitura, nunca recalculamos.
 */
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { formatNumber } from "@/lib/format";

import type { ResultValue, ToolResult } from "./api";

/** Texto de um valor do resultado: números formatados, vazio vira traço. */
export function valueText(value: ResultValue): string {
  if (value === null) return "—";
  if (typeof value === "boolean") return value ? "Yes" : "No";
  if (typeof value === "number") return formatNumber(value);
  return value;
}

/** Colunas em que todo valor preenchido é número: ficam alinhadas à direita. */
export function numericColumnIndexes(rows: ResultValue[][], columnCount: number): Set<number> {
  const indexes = new Set<number>();
  for (let c = 0; c < columnCount; c++) {
    const values = rows.map((row) => row[c] ?? null).filter((v) => v !== null);
    if (values.length > 0 && values.every((v) => typeof v === "number")) indexes.add(c);
  }
  return indexes;
}

function ResultTable({ columns, rows }: { columns: string[]; rows: ResultValue[][] }) {
  const numeric = numericColumnIndexes(rows, columns.length);
  return (
    <div className="overflow-x-auto rounded-lg border border-border">
      <Table>
        <TableHeader>
          <TableRow className="hover:bg-transparent">
            {columns.map((column, c) => (
              <TableHead key={column} className={numeric.has(c) ? "text-right" : undefined}>
                {column}
              </TableHead>
            ))}
          </TableRow>
        </TableHeader>
        <TableBody>
          {rows.map((row, r) => (
            <TableRow key={r}>
              {row.map((cell, c) => (
                <TableCell
                  key={c}
                  className={numeric.has(c) ? "text-right tabular" : "max-w-64 truncate"}
                >
                  {valueText(cell)}
                </TableCell>
              ))}
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </div>
  );
}

export function ToolResultView({ result }: { result: ToolResult }) {
  const facts = result.facts ?? [];
  const tables = result.tables ?? [];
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

      {tables.map((table, index) => (
        <figure key={`${table.title}-${index}`} className="grid gap-2">
          <figcaption className="text-sm font-medium text-fg">{table.title}</figcaption>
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
