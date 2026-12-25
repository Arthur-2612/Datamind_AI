/**
 * O resultado do treino, lido do passo `train_models` para virar desenho.
 *
 * Nada é calculado de novo: as notas, os erros e as previsões saem das tabelas
 * e dos gráficos que o servidor mandou. Como as colunas chegam já traduzidas
 * (ADR-0022), a busca usa os rótulos nos dois idiomas, como em finding.ts.
 */
import type { AnalysisDetail, AnalysisTask, ResultValue } from "./api";
import { factNumber, factValue } from "./finding";

export const COLUMN = {
  comparison: ["Model comparison", "Comparação de modelos"],
  model: ["Model", "Modelo"],
  averageError: ["Test MAE", "MAE no teste"],
} as const satisfies Record<string, readonly [english: string, portuguese: string]>;

export interface ScoredModel {
  name: string;
  score: number;
}

export interface ModelResult {
  target: string;
  /** null quando nenhum modelo venceu o palpite de referência. */
  recommended: string | null;
  /** O nome da nota usada para escolher, como o servidor escreveu (ex.: "CV RMSE"). */
  metric: string;
  lowerIsBetter: boolean;
  /** Do melhor para o pior. */
  models: ScoredModel[];
  /** Erro médio do recomendado no teste (só regressão). */
  averageError: number | undefined;
  importance: { column: string; value: number }[];
  /** Real e previsto das linhas de teste; o servidor manda no máximo 2.000. */
  points: { actual: number; predicted: number }[];
  trainingRows: number;
  testRows: number;
}

const has = (labels: readonly string[], text: string | undefined) =>
  text !== undefined && labels.includes(text);

const isNumber = (value: ResultValue | undefined): value is number =>
  typeof value === "number" && Number.isFinite(value);

function readComparison(task: AnalysisTask) {
  const table = task.result?.tables?.find(({ title }) => has(COLUMN.comparison, title));
  if (!table) return null;
  const name = table.columns.findIndex((column) => has(COLUMN.model, column));
  // A nota da validação cruzada é sempre a primeira coluna depois do nome.
  const score = name + 1;
  const error = table.columns.findIndex((column) => has(COLUMN.averageError, column));
  const metric = table.columns[score];
  if (name < 0 || metric === undefined) return null;
  return { rows: table.rows, name, score, error, metric };
}

export function modelResult(analysis: Pick<AnalysisDetail, "tasks">): ModelResult | null {
  const task = analysis.tasks.find((item) => item.tool === "train_models" && item.result);
  const comparison = task ? readComparison(task) : null;
  const target = factValue(task, "target");
  const trainingRows = factNumber(task, "trainingRows");
  const testRows = factNumber(task, "testRows");
  if (!task || !comparison || typeof target !== "string") return null;
  if (trainingRows === undefined || testRows === undefined) return null;

  const { rows, name, score, error, metric } = comparison;
  const recommended = factValue(task, "recommended");
  // RMSE é erro (menor é melhor); F1 é acerto (maior é melhor).
  const lowerIsBetter = metric.includes("RMSE");
  const models = rows
    .flatMap((row) =>
      isNumber(row[score]) ? [{ name: String(row[name]), score: row[score] }] : [],
    )
    .sort((a, b) => (lowerIsBetter ? a.score - b.score : b.score - a.score));
  const winner = rows.find((row) => row[name] === recommended);
  const averageError = winner?.[error];

  const charts = task.result?.charts ?? [];
  const bars = charts.find((chart) => chart.kind === "bar")?.series[0];
  const scatter = charts.find((chart) => chart.kind === "scatter")?.series[0];

  return {
    target,
    recommended: typeof recommended === "string" ? recommended : null,
    metric,
    lowerIsBetter,
    models,
    averageError: isNumber(averageError) ? averageError : undefined,
    importance: (bars?.x ?? []).flatMap((column, i) => {
      const value = bars?.y?.[i];
      return isNumber(value) ? [{ column: String(column), value }] : [];
    }),
    points: (scatter?.x ?? []).flatMap((actual, i) => {
      const predicted = scatter?.y?.[i];
      return isNumber(actual) && isNumber(predicted) ? [{ actual, predicted }] : [];
    }),
    trainingRows,
    testRows,
  };
}
