"use client";

import { Badge } from "@/components/ui/badge";

import type { ColumnProfile } from "./api";
import { useI18n } from "@/i18n";
import type { MessageKey } from "@/i18n";

export const KIND_LABEL = {
  numeric: "Number",
  categorical: "Category",
  text: "Text",
  datetime: "Date",
  boolean: "Yes/No",
} satisfies Record<ColumnProfile["kind"], MessageKey>;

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
  const { t, fmt } = useI18n();
  const highest = Math.max(...counts, 1);
  const first = edges[0];
  const last = edges[edges.length - 1];
  return (
    <figure className="grid gap-1">
      <div
        role="img"
        aria-label={t("Distribution of {column}: {counts} ranges from {value} to {value2}", {
          column,
          counts: counts.length,
          value: fmt.formatNumber(first ?? 0),
          value2: fmt.formatNumber(last ?? 0),
        })}
        className="flex h-14 items-end gap-px"
      >
        {counts.map((count, i) => (
          <div
            key={i}
            title={t("{from} to {to}: {count}", {
              from: fmt.formatNumber(edges[i] ?? 0),
              to: fmt.formatNumber(edges[i + 1] ?? 0),
              count: fmt.formatInteger(count),
            })}
            className="flex-1"
            // Uma faixa com valores nunca some por completo: mínimo de 2px.
            style={{
              height: count === 0 ? 0 : `max(2px, ${(count / highest) * 100}%)`,
              // A mesma cor que a faixa tem no desenho grande.
              backgroundColor: `var(--field-${Math.round((i / Math.max(1, counts.length - 1)) * 9)})`,
            }}
          />
        ))}
      </div>
      <figcaption className="flex justify-between text-xs text-fg-muted tabular">
        <span>{fmt.formatNumber(first ?? 0)}</span>
        <span>{fmt.formatNumber(last ?? 0)}</span>
      </figcaption>
    </figure>
  );
}

function TopValues({ column, rowCount }: { column: ColumnProfile; rowCount: number }) {
  const { t, fmt } = useI18n();
  const values = column.top_values ?? [];
  if (values.length === 0) return null;
  // A barra mostra a fatia de linhas preenchidas que tem esse valor.
  const filled = Math.max(rowCount - column.missing, 1);
  const others = column.unique - values.length;
  return (
    <ul
      className="grid gap-1"
      aria-label={t("Most frequent values of {column}", { column: column.name })}
    >
      {values.map((item) => (
        <li key={item.value} className="grid grid-cols-[minmax(0,1fr)_4rem] items-center gap-3">
          <div className="relative min-w-0">
            <div
              aria-hidden
              className="absolute inset-y-0 left-0 rounded-sm bg-surface-raised"
              style={{ width: `${(item.count / filled) * 100}%` }}
            />
            <span className="relative block truncate px-1.5 py-0.5 text-sm text-fg">
              {item.value}
            </span>
          </div>
          <span className="text-right text-sm text-fg-muted tabular">
            {fmt.formatInteger(item.count)}
          </span>
        </li>
      ))}
      {others > 0 ? (
        <li className="px-1.5 text-xs text-fg-muted">
          {others === 1
            ? t("and 1 other value")
            : t("and {n} other values", { n: fmt.formatInteger(others) })}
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
  const { t, fmt } = useI18n();
  if (column.numeric) {
    const n = column.numeric;
    return (
      <div className="grid gap-4 md:grid-cols-[minmax(0,1fr)_14rem]">
        <dl className="grid grid-cols-3 gap-x-4 gap-y-2 sm:grid-cols-4">
          <Stat label={t("Mean")} value={fmt.formatNumber(n.mean)} />
          <Stat
            label={t("Std. deviation")}
            value={n.std === null ? "—" : fmt.formatNumber(n.std)}
          />
          <Stat label={t("Minimum")} value={fmt.formatNumber(n.min)} />
          <Stat label={t("Maximum")} value={fmt.formatNumber(n.max)} />
          <Stat label={t("25th percentile")} value={fmt.formatNumber(n.q1)} />
          <Stat label={t("Median")} value={fmt.formatNumber(n.median)} />
          <Stat label={t("75th percentile")} value={fmt.formatNumber(n.q3)} />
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
        <Stat label={t("Earliest")} value={fmt.formatDate(column.date_range.min)} />
        <Stat label={t("Latest")} value={fmt.formatDate(column.date_range.max)} />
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
  const { t, fmt } = useI18n();
  return (
    <ul className="divide-y divide-border rounded-xl bg-surface">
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
              <Badge>{t(KIND_LABEL[column.kind])}</Badge>
            </div>
            <p className="text-sm text-fg-muted tabular">
              {fmt.formatInteger(column.unique)} {t("distinct")}
              {column.missing > 0 ? (
                <>
                  ,{" "}
                  <span className={column.missing_pct > 20 ? "text-warning" : undefined}>
                    {fmt.formatInteger(column.missing)} {t("empty (")}
                    {fmt.formatPercent(column.missing_pct)})
                  </span>
                </>
              ) : (
                `, ${t("none empty")}`
              )}
            </p>
          </div>
          <ColumnDetails column={column} rowCount={rowCount} />
        </li>
      ))}
    </ul>
  );
}
