/**
 * Comparação de duas análises pelos destaques do relatório (ADR-0017).
 *
 * Os destaques são fatos calculados pelo Python (rótulo + valor) agrupados por
 * passo. Aqui só alinhamos as duas listas pela dupla passo + rótulo; nenhum
 * número novo é calculado.
 */
import type { AnalysisDetail, ResultValue } from "@/features/analyses/api";

export interface ComparisonRow {
  task: string;
  label: string;
  left: ResultValue | undefined;
  right: ResultValue | undefined;
}

type Report = AnalysisDetail["report"];

function facts(report: Report): Map<string, { task: string; label: string; value: ResultValue }> {
  const items = new Map<string, { task: string; label: string; value: ResultValue }>();
  for (const highlight of report?.highlights ?? []) {
    for (const fact of highlight.facts) {
      // A primeira ocorrência vale, como no relatório.
      const key = `${highlight.task}\u0000${fact.label}`;
      if (!items.has(key))
        items.set(key, { task: highlight.task, label: fact.label, value: fact.value });
    }
  }
  return items;
}

export function compareReports(left: Report, right: Report): ComparisonRow[] {
  const a = facts(left);
  const b = facts(right);
  const rows: ComparisonRow[] = [];
  // Ordem: os fatos da esquerda, depois os que só existem na direita.
  for (const [key, item] of a) {
    rows.push({ task: item.task, label: item.label, left: item.value, right: b.get(key)?.value });
  }
  for (const [key, item] of b) {
    if (!a.has(key))
      rows.push({ task: item.task, label: item.label, left: undefined, right: item.value });
  }
  return rows;
}

/** Os dois lados têm o mesmo valor? (Ausente de um lado conta como diferente.) */
export function sameValue(row: ComparisonRow): boolean {
  return row.left !== undefined && row.right !== undefined && row.left === row.right;
}
