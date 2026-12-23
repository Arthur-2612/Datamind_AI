/**
 * Tabela que compara métricas de dois ou mais modelos, lado a lado.
 * O melhor valor de cada linha fica em destaque, respeitando o sentido da
 * métrica (no RMSE, o menor ganha).
 */
import { CircleAlert } from "lucide-react";

import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { formatNumber } from "@/lib/format";

import type { Model } from "./api";
import { compareModels, differentData } from "./compare";

export function modelLabel(model: Pick<Model, "name" | "model_version">): string {
  return `${model.name} v${model.model_version}`;
}

export function ModelComparison({ models }: { models: readonly Model[] }) {
  const rows = compareModels(models);
  return (
    <div className="grid gap-3">
      {differentData(models) ? (
        <p className="flex items-start gap-2 text-sm text-fg">
          <CircleAlert aria-hidden className="mt-0.5 size-4 shrink-0 text-warning" />
          These models were trained on different data, so their metrics are not directly comparable.
        </p>
      ) : null}
      <div className="overflow-x-auto rounded-xl border border-border bg-surface">
        <Table>
          <TableHeader>
            <TableRow className="hover:bg-transparent">
              <TableHead>Metric</TableHead>
              {models.map((model) => (
                <TableHead key={model.id} className="text-right">
                  <span className="block">{modelLabel(model)}</span>
                  <span className="block font-normal text-fg-muted">{model.algorithm}</span>
                </TableHead>
              ))}
            </TableRow>
          </TableHeader>
          <TableBody>
            {rows.map((row) => (
              <TableRow key={row.name}>
                <TableCell>
                  <span className="block text-fg">{row.name}</span>
                  <span className="block text-sm text-fg-muted">
                    {row.higherIsBetter ? "Higher is better" : "Lower is better"}
                  </span>
                </TableCell>
                {row.values.map((value, index) => (
                  <TableCell
                    key={models[index]!.id}
                    className={
                      row.best.has(index)
                        ? "text-right font-semibold text-fg tabular"
                        : "text-right text-fg-muted tabular"
                    }
                  >
                    {value === undefined ? "—" : formatNumber(value)}
                    {row.best.has(index) ? <span className="sr-only"> (best)</span> : null}
                  </TableCell>
                ))}
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </div>
    </div>
  );
}
