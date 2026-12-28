/**
 * O achado de uma análise em uma frase, montado com os fatos que as
 * ferramentas calcularam.
 *
 * Os fatos chegam da API já no idioma da pessoa e sem um código estável
 * (ADR-0022); por isso a busca é pelo rótulo nos dois idiomas. Se o rótulo não
 * for encontrado, não mostramos nada: melhor sem frase do que frase errada.
 * O teste confere que estes rótulos existem no catálogo do backend.
 */
import type { I18n } from "@/i18n";

import type { AnalysisDetail, AnalysisTask, ResultValue } from "./api";

export const FACT = {
  rows: ["Rows", "Linhas"],
  anomalies: ["Anomalies found", "Anomalias encontradas"],
  rowsChecked: ["Rows checked", "Linhas verificadas"],
  method: ["Method", "Método"],
  pair: ["Strongest pair", "Par mais forte"],
  correlation: ["Strongest correlation", "Correlação mais forte"],
  emptyCells: ["Empty cells", "Células vazias"],
  repeatedRows: ["Repeated rows", "Linhas repetidas"],
  columnsTested: ["Columns tested", "Colunas testadas"],
  columnsNormal: ["Columns that look normal", "Colunas que parecem normais"],
  target: ["Target", "Alvo"],
  recommended: ["Recommended model", "Modelo recomendado"],
  testR2: ["Test R²", "R² no teste"],
  testAccuracy: ["Test accuracy", "Acurácia no teste"],
  trainingRows: ["Training rows", "Linhas de treino"],
  testRows: ["Test rows", "Linhas de teste"],
  groupsFound: ["Groups found", "Grupos encontrados"],
} as const satisfies Record<string, readonly [english: string, portuguese: string]>;

export function factValue(
  task: Pick<AnalysisTask, "result"> | undefined,
  name: keyof typeof FACT,
): ResultValue | undefined {
  const labels: readonly string[] = FACT[name];
  return task?.result?.facts?.find((fact) => labels.includes(fact.label))?.value;
}

export function factNumber(
  task: Pick<AnalysisTask, "result"> | undefined,
  name: keyof typeof FACT,
): number | undefined {
  const value = factValue(task, name);
  return typeof value === "number" ? value : undefined;
}

/** O detector que resume a análise: o Isolation Forest olha todas as colunas juntas. */
export function mainDetection(analysis: Pick<AnalysisDetail, "tasks">): AnalysisTask | undefined {
  const detections = analysis.tasks.filter((task) => factNumber(task, "anomalies") !== undefined);
  return detections.find((task) => task.tool === "isolation_forest") ?? detections[0];
}

export function finding(
  analysis: Pick<AnalysisDetail, "analysis_type" | "tasks">,
  { t, fmt }: Pick<I18n, "t" | "fmt">,
): string | null {
  const byTool = (tool: string) => analysis.tasks.find((task) => task.tool === tool);

  switch (analysis.analysis_type) {
    case "machine_learning": {
      const models = byTool("train_models");
      const target = factValue(models, "target");
      const r2 = factNumber(models, "testR2");
      const accuracy = factNumber(models, "testAccuracy");
      if (typeof target === "string" && r2 !== undefined) {
        return t("Predicts {target} with an R² of {score}", {
          target,
          score: fmt.formatNumber(r2),
        });
      }
      if (typeof target === "string" && accuracy !== undefined) {
        return t("Predicts {target} and is right {score} of the time", {
          target,
          score: fmt.formatPercent(accuracy * 100),
        });
      }
      // O fato existe mas vem vazio quando nenhum modelo venceu a referência.
      if (typeof target === "string" && factValue(models, "recommended") === null) {
        return t("No model predicts {target} better than the baseline", { target });
      }
      const groups = factNumber(byTool("clustering"), "groupsFound");
      return groups === undefined
        ? null
        : t("{n} groups of similar rows", { n: fmt.formatInteger(groups) });
    }
    case "anomaly_detection": {
      const detection = mainDetection(analysis);
      const found = factNumber(detection, "anomalies");
      const method = factValue(detection, "method");
      if (found === undefined || typeof method !== "string") return null;
      return found === 1
        ? t("1 unusual row by {method}", { method })
        : t("{n} unusual rows by {method}", { n: fmt.formatInteger(found), method });
    }
    case "statistical": {
      const normality = byTool("normality_test");
      const tested = factNumber(normality, "columnsTested");
      const normal = factNumber(normality, "columnsNormal");
      if (tested === undefined || normal === undefined) return null;
      // Com uma coluna só, "nenhuma das 1 colunas" não é uma frase.
      if (tested === 1) {
        return normal === 0
          ? t("The only column tested does not look normal")
          : t("The only column tested looks normal");
      }
      if (normal === 0) {
        return t("None of the {n} columns looks normal", { n: fmt.formatInteger(tested) });
      }
      return normal === 1
        ? t("1 of {n} columns looks normal", { n: fmt.formatInteger(tested) })
        : t("{normal} of {n} columns look normal", {
            normal: fmt.formatInteger(normal),
            n: fmt.formatInteger(tested),
          });
    }
    case "exploratory": {
      const correlation = byTool("correlation");
      const pair = factValue(correlation, "pair");
      const strength = factNumber(correlation, "correlation");
      return typeof pair !== "string" || strength === undefined
        ? null
        : t("Strongest pair: {pair} ({value})", { pair, value: fmt.formatNumber(strength) });
    }
    case "data_quality": {
      const empty = factNumber(byTool("missing_values"), "emptyCells");
      const repeated = factNumber(byTool("duplicate_rows"), "repeatedRows");
      if (empty === undefined || repeated === undefined) return null;
      return t("{cells} and {rows}", {
        cells:
          empty === 1 ? t("1 empty cell") : t("{n} empty cells", { n: fmt.formatInteger(empty) }),
        rows:
          repeated === 1
            ? t("1 repeated row")
            : t("{n} repeated rows", { n: fmt.formatInteger(repeated) }),
      });
    }
  }
}
