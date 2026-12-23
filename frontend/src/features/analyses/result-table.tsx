/**
 * Tabela de resultado, usada pelas tabelas das ferramentas e pela versão em
 * tabela de cada gráfico.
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

import type { ResultValue } from "./api";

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

export function ResultTable({ columns, rows }: { columns: string[]; rows: ResultValue[][] }) {
  const numeric = numericColumnIndexes(rows, columns.length);
  return (
    <div className="overflow-x-auto rounded-xl border border-border bg-surface">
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
