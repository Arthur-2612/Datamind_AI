"use client";

import { Badge } from "@/components/ui/badge";
import { formatDate, formatInteger, formatNumber, formatPercent } from "@/lib/format";

import type { ColumnProfile } from "./api";

export const KIND_LABEL: Record<ColumnProfile["kind"], string> = {
  numeric: "Number",
  categorical: "Category",
  text: "Text",
  datetime: "Date",
  boolean: "Yes/No",
};

/**
 * Histograma feito só com divs: cada barra tem altura proporcional à contagem
 * da faixa. Os números vêm prontos do servidor (pandas); aqui só desenhamos.
 */
export function Histogram({
  edges,
  counts,
  column,
}: {
  edges: number[];
  counts: number[];
  column: string;
}) {
  const highest = Math.max(...counts, 1);
  const first = edges[0];
  const last = edges[edges.length - 1];
  return (
    <figure className="grid gap-1">
      <div
        role="img"
        aria-label={`Distribution of ${column}: ${counts.length} ranges from ${formatNumber(first ?? 0)} to ${formatNumber(last ?? 0)}`}
        className="flex h-14 items-end gap-px"
      >
        {counts.map((count, i) => (
          <div
            key={i}
            title={`${formatNumber(edges[i] ?? 0)} to ${formatNumber(edges[i + 1] ?? 0)}: ${formatInteger(count)}`}
            className="flex-1 rounded-t-[2px] bg-primary/70"
            // Uma faixa com valores nunca some por completo: mínimo de 2px.
            style={{ height: count === 0 ? 0 : `max(2px, ${(count / highest) * 100}%)` }}
          />
        ))}
      </div>
      <figcaption className="flex justify-between text-xs text-fg-muted tabular">
        <span>{formatNumber(first ?? 0)}</span>
        <span>{formatNumber(last ?? 0)}</span>
      </figcaption>
    </figure>
  );
}

function TopValues({ column, rowCount }: { column: ColumnProfile; rowCount: number }) {
  const values = column.top_values ?? [];
  if (values.length === 0) return null;
  // A barra mostra a fatia de linhas preenchidas que tem esse valor.
  const filled = Math.max(rowCount - column.missing, 1);
  const others = column.unique - values.length;
  return (
    <ul className="grid gap-1" aria-label={`Most frequent values of ${column.name}`}>
      {values.map((item) => (
        <li key={item.value} className="grid grid-cols-[minmax(0,1fr)_4rem] items-center gap-3">
          <div className="relative min-w-0">
            <div
              aria-hidden
              className="absolute inset-y-0 left-0 rounded-sm bg-primary-subtle"
              style={{ width: `${(item.count / filled) * 100}%` }}
            />
            <span className="relative block truncate px-1.5 py-0.5 text-sm text-fg">
              {item.value}
            </span>
          </div>
          <span className="text-right text-sm text-fg-muted tabular">
            {formatInteger(item.count)}
          </span>
        </li>
      ))}
      {others > 0 ? (
        <li className="px-1.5 text-xs text-fg-muted">
          and {formatInteger(others)} other {others === 1 ? "value" : "values"}
        </li>
      ) : null}
    </ul>
  );
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <div className="grid gap-0.5">
      <dt className="text-xs text-fg-muted">{label}</dt>
      <dd className="text-sm text-fg tabular">{value}</dd>
    </div>
  );
}

function ColumnDetails({ column, rowCount }: { column: ColumnProfile; rowCount: number }) {
  if (column.numeric) {
    const n = column.numeric;
    return (
      <div className="grid gap-4 md:grid-cols-[minmax(0,1fr)_14rem]">
        <dl className="grid grid-cols-3 gap-x-4 gap-y-2 sm:grid-cols-4">
          <Stat label="Mean" value={formatNumber(n.mean)} />
          <Stat label="Std. deviation" value={n.std === null ? "—" : formatNumber(n.std)} />
          <Stat label="Minimum" value={formatNumber(n.min)} />
          <Stat label="Maximum" value={formatNumber(n.max)} />
          <Stat label="25th percentile" value={formatNumber(n.q1)} />
          <Stat label="Median" value={formatNumber(n.median)} />
          <Stat label="75th percentile" value={formatNumber(n.q3)} />
        </dl>
        {column.histogram ? (
          <Histogram
            column={column.name}
            edges={column.histogram.edges}
            counts={column.histogram.counts}
          />
        ) : null}
      </div>
    );
  }
  if (column.date_range) {
    return (
      <dl className="grid grid-cols-2 gap-x-4 sm:grid-cols-4">
        <Stat label="Earliest" value={formatDate(column.date_range.min)} />
        <Stat label="Latest" value={formatDate(column.date_range.max)} />
      </dl>
    );
  }
  return <TopValues column={column} rowCount={rowCount} />;
}

export function ColumnProfiles({
  columns,
  rowCount,
}: {
  columns: ColumnProfile[];
  rowCount: number;
}) {
  return (
    <ul className="divide-y divide-border rounded-xl border border-border bg-surface">
      {columns.map((column) => (
        <li
          key={column.name}
          className="grid gap-4 px-4 py-4 lg:grid-cols-[16rem_minmax(0,1fr)] lg:gap-8"
        >
          <div className="grid content-start gap-1.5">
            <div className="flex items-center gap-2">
              <h3 className="truncate font-medium text-fg" title={column.name}>
                {column.name}
              </h3>
              <Badge>{KIND_LABEL[column.kind]}</Badge>
            </div>
            <p className="text-sm text-fg-muted tabular">
              {formatInteger(column.unique)} distinct
              {column.missing > 0 ? (
                <>
                  ,{" "}
                  <span className={column.missing_pct > 20 ? "text-warning" : undefined}>
                    {formatInteger(column.missing)} empty ({formatPercent(column.missing_pct)})
                  </span>
                </>
              ) : (
                ", none empty"
              )}
            </p>
          </div>
          <ColumnDetails column={column} rowCount={rowCount} />
        </li>
      ))}
    </ul>
  );
}
