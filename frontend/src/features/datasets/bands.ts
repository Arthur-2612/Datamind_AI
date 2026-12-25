/**
 * As faixas de uma coluna: o que o perfil calculado pelo servidor sabe dizer
 * sobre como as linhas se dividem. Números vêm em 10 faixas; categorias, nos 5
 * valores mais comuns; o resto vira "outros" (ADR-0023, item 1).
 *
 * Nada aqui é estimado: a soma das faixas é sempre o total de linhas.
 */
import { INK } from "@/components/field/shape";
import type { Stack } from "@/components/field/data-shapes";
import { toCells } from "@/components/field/scale";
import type { I18n } from "@/i18n";

import type { ColumnProfile } from "./api";

export type Band =
  | { kind: "range"; from: number; to: number; rows: number }
  | { kind: "value"; value: string; rows: number }
  | { kind: "dates"; from: string; to: string; rows: number }
  | { kind: "others"; rows: number }
  | { kind: "filled"; rows: number }
  | { kind: "empty"; rows: number };

export function columnBands(column: ColumnProfile, rowCount: number): Band[] {
  const filled = rowCount - column.missing;
  const bands: Band[] = [];
  if (column.histogram) {
    const { edges, counts } = column.histogram;
    counts.forEach((rows, i) =>
      bands.push({ kind: "range", from: edges[i] ?? 0, to: edges[i + 1] ?? 0, rows }),
    );
  } else if (column.top_values?.length) {
    for (const { value, count } of column.top_values) {
      bands.push({ kind: "value", value, rows: count });
    }
  } else if (column.date_range && filled > 0) {
    bands.push({
      kind: "dates",
      from: column.date_range.min,
      to: column.date_range.max,
      rows: filled,
    });
  } else if (filled > 0) {
    bands.push({ kind: "filled", rows: filled });
  }
  const others = filled - bands.reduce((sum, band) => sum + band.rows, 0);
  if (others > 0) bands.push({ kind: "others", rows: others });
  if (column.missing > 0) bands.push({ kind: "empty", rows: column.missing });
  return bands;
}

export function bandLabel(band: Band, { t, fmt }: Pick<I18n, "t" | "fmt">): string {
  switch (band.kind) {
    case "range":
      return t("{from} to {to}", {
        from: fmt.formatNumber(band.from),
        to: fmt.formatNumber(band.to),
      });
    case "value":
      return band.value;
    case "dates":
      return t("{from} to {to}", { from: fmt.formatDate(band.from), to: fmt.formatDate(band.to) });
    case "others":
      return t("others");
    case "filled":
      return t("filled in");
    case "empty":
      return t("empty");
  }
}

/** As faixas em quadradinhos. As vazias ficam na cor do texto, fora da escala de valores. */
export function bandStacks(bands: readonly Band[], rowsEach: number): Stack[] {
  const valued = bands.filter((band) => band.kind !== "empty").length;
  return bands.map((band, i) => ({
    count: toCells(band.rows, rowsEach),
    tone: band.kind === "empty" ? INK.text : valued > 1 ? i / (valued - 1) : 0.5,
  }));
}

/**
 * As colunas que valem um atalho na visão geral: primeiro as numéricas, que têm
 * forma, depois as categorias. Datas e textos livres ficam de fora.
 */
export function chartableColumns(
  columns: readonly ColumnProfile[],
  limit: number,
): ColumnProfile[] {
  const numeric = columns.filter((c) => c.histogram && c.histogram.counts.length > 1);
  const grouped = columns.filter((c) => c.top_values && c.top_values.length > 1);
  const firstNumeric = numeric.slice(0, Math.max(3, limit - grouped.length));
  return [...firstNumeric, ...grouped].slice(0, limit);
}
