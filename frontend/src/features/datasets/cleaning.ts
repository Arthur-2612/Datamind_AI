/**
 * Regras da tela de limpeza, sem React (fáceis de testar).
 *
 * O servidor confere a receita de novo antes de rodar (ADR-0020); aqui só
 * ajudamos a pessoa a montar uma receita que faça sentido: cada passo vê as
 * colunas que existirão naquele ponto, e as frases descrevem o que foi pedido
 * e o que o servidor calculou. Nenhum número é estimado no navegador.
 */
import { formatInteger, formatNumber } from "@/lib/format";

import type { CleaningOperation, ColumnProfile, DatasetVersion } from "./api";

export type OperationName = CleaningOperation["operation"];
type Kind = ColumnProfile["kind"];

export interface StepColumn {
  name: string;
  kind: Kind;
}

export const OPERATION_LABEL: Record<OperationName, string> = {
  remove_duplicate_rows: "Remove repeated rows",
  remove_rows_with_empty: "Remove rows with empty cells",
  fill_empty: "Fill empty cells",
  remove_columns: "Remove columns",
  convert_type: "Change a column's type",
  trim_text: "Trim spaces from text",
};

export const OPERATION_NAMES = Object.keys(OPERATION_LABEL) as OperationName[];

const TEXT_KINDS: readonly Kind[] = ["text", "categorical"];
const CONVERTED_KIND = { number: "numeric", date: "datetime", text: "text" } as const;
const METHOD_TEXT = {
  mean: "the mean",
  median: "the median",
  most_common: "the most common value",
};

export function isTextColumn(column: StepColumn): boolean {
  return TEXT_KINDS.includes(column.kind);
}

/** Um passo novo, com os parâmetros mais simples daquela operação. */
export function newStep(
  operation: OperationName,
  columns: readonly StepColumn[],
): CleaningOperation {
  const first = columns[0]?.name ?? "";
  switch (operation) {
    case "remove_duplicate_rows":
      return { operation };
    case "remove_rows_with_empty":
      return { operation, columns: [] };
    case "fill_empty": {
      const numeric = columns.find((c) => c.kind === "numeric");
      return numeric
        ? { operation, column: numeric.name, method: "median" }
        : { operation, column: first, method: "most_common" };
    }
    case "remove_columns":
      return { operation, columns: [] };
    case "convert_type":
      return { operation, column: first, to: "number" };
    case "trim_text":
      return { operation, columns: [] };
  }
}

/** As colunas que existem antes do passo ``index``, aplicando os anteriores. */
export function columnsAt(
  base: readonly StepColumn[],
  steps: readonly CleaningOperation[],
  index: number,
): StepColumn[] {
  let columns = base.map((c) => ({ ...c }));
  for (const step of steps.slice(0, index)) {
    if (step.operation === "remove_columns") {
      const removed = new Set(step.columns);
      columns = columns.filter((c) => !removed.has(c.name));
    } else if (step.operation === "convert_type") {
      columns = columns.map((c) =>
        c.name === step.column ? { ...c, kind: CONVERTED_KIND[step.to] } : c,
      );
    }
  }
  return columns;
}

/** Por que o passo ainda não pode ser enviado; null quando está completo. */
export function stepProblem(
  step: CleaningOperation,
  columns: readonly StepColumn[],
): string | null {
  const names = new Set(columns.map((c) => c.name));
  const missing = (list: readonly string[] | undefined) => (list ?? []).find((n) => !names.has(n));
  switch (step.operation) {
    case "remove_duplicate_rows":
      return null;
    case "remove_rows_with_empty":
    case "trim_text": {
      const gone = missing(step.columns);
      return gone ? `Column ${gone} no longer exists at this step.` : null;
    }
    case "remove_columns": {
      if (step.columns.length === 0) return "Choose at least one column to remove.";
      if (step.columns.length >= columns.length) return "At least one column must remain.";
      const gone = missing(step.columns);
      return gone ? `Column ${gone} no longer exists at this step.` : null;
    }
    case "convert_type":
      return names.has(step.column) ? null : "Choose a column.";
    case "fill_empty": {
      if (!names.has(step.column)) return "Choose a column.";
      if (
        step.method === "value" &&
        (step.value === null || step.value === undefined || step.value === "")
      ) {
        return "Type the value to fill empty cells with.";
      }
      return null;
    }
  }
}

function list(names: readonly string[]): string {
  return names.join(", ");
}

/** O passo em uma frase, como a pessoa pediu. */
export function describeStep(step: CleaningOperation): string {
  switch (step.operation) {
    case "remove_duplicate_rows":
      return "Remove repeated rows, keeping the first of each";
    case "remove_rows_with_empty":
      return step.columns?.length
        ? `Remove rows with an empty cell in ${list(step.columns)}`
        : "Remove rows with an empty cell in any column";
    case "fill_empty":
      return step.method === "value"
        ? `Fill empty cells in ${step.column} with ${String(step.value)}`
        : `Fill empty cells in ${step.column} with ${METHOD_TEXT[step.method]}`;
    case "remove_columns":
      return `Remove ${list(step.columns)}`;
    case "convert_type":
      return `Change ${step.column} to ${step.to}`;
    case "trim_text":
      return step.columns?.length
        ? `Trim spaces in ${list(step.columns)}`
        : "Trim spaces in every text column";
  }
}

function plural(count: number, one: string, many: string): string {
  return `${formatInteger(count)} ${count === 1 ? one : many}`;
}

function valueText(value: unknown): string {
  return typeof value === "number" ? formatNumber(value) : String(value);
}

/** O que o servidor contou ao aplicar o passo, em uma frase. */
export function describeChanges(changes: Record<string, unknown>): string {
  const count = (key: string) => (typeof changes[key] === "number" ? changes[key] : 0);
  if ("rows_removed" in changes) return `${plural(count("rows_removed"), "row", "rows")} removed`;
  if ("cells_filled" in changes) {
    return `${plural(count("cells_filled"), "cell", "cells")} filled with ${valueText(changes.value)}`;
  }
  if ("columns_removed" in changes) {
    const removed = Array.isArray(changes.columns_removed) ? changes.columns_removed.length : 0;
    return `${plural(removed, "column", "columns")} removed`;
  }
  if ("values_emptied" in changes) {
    const emptied = count("values_emptied");
    return emptied === 0
      ? "every value converted"
      : `${plural(emptied, "value", "values")} could not be converted and became empty`;
  }
  if ("cells_changed" in changes)
    return `${plural(count("cells_changed"), "cell", "cells")} changed`;
  return "done";
}

/**
 * Fatos que o perfil da versão base já conhece, para ajudar a escolher. Só
 * valem para a base: passos anteriores podem mudar esses números, e então o
 * resultado real aparece na lista de versões depois da limpeza.
 */
export function baseFact(
  step: CleaningOperation,
  profile: { duplicate_rows: number; columns: readonly ColumnProfile[] },
  baseNumber: number,
): string | null {
  const byName = new Map(profile.columns.map((c) => [c.name, c]));
  if (step.operation === "remove_duplicate_rows") {
    return `Version ${baseNumber} has ${plural(profile.duplicate_rows, "repeated row", "repeated rows")}.`;
  }
  if (step.operation === "fill_empty") {
    const column = byName.get(step.column);
    return column
      ? `In version ${baseNumber}, ${step.column} has ${plural(column.missing, "empty cell", "empty cells")}.`
      : null;
  }
  return null;
}

/** Converte o texto digitado no tipo que a coluna guarda. */
export function parseFillValue(text: string, kind: Kind): string | number | boolean | null {
  const trimmed = text.trim();
  if (trimmed === "") return null;
  if (kind === "numeric") {
    const value = Number(trimmed.replace(",", "."));
    return Number.isFinite(value) ? value : null;
  }
  if (kind === "boolean") return trimmed === "true";
  return trimmed;
}

/** Versões que podem servir de base ou ser lidas: as prontas. */
export function readyVersions(versions: readonly DatasetVersion[]): DatasetVersion[] {
  return versions.filter((v) => v.status === "ready");
}
