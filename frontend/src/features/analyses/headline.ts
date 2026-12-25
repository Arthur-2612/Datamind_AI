import type { I18n } from "@/i18n";

import type { AnalysisDetail } from "./api";
import { factNumber, finding } from "./finding";
import { modelResult } from "./model-result";

/**
 * Abaixo disto o erro é só a sobra das contas com decimais do computador
 * (algo como 1,78e-15): o modelo acertou tudo, e o título fala do R².
 */
const ROUNDING_RESIDUE = 1e-9;

/**
 * O título da página quando a análise termina: o achado, com o nome do modelo
 * quando houve treino. `null` quando não há o que afirmar; aí fica o tipo da análise.
 */
export function headline(
  analysis: Pick<AnalysisDetail, "analysis_type" | "tasks">,
  i18n: Pick<I18n, "t" | "fmt">,
): string | null {
  const { t, fmt } = i18n;
  const result = modelResult(analysis);
  if (!result) return finding(analysis, i18n);

  const { recommended: model, target, averageError } = result;
  if (!model) return t("No model predicts {target} better than the baseline", { target });
  if (averageError !== undefined && averageError > ROUNDING_RESIDUE) {
    return t("{model} predicts {target} and is off by {error} on average", {
      model,
      target,
      error: fmt.formatNumber(averageError),
    });
  }
  const accuracy = factNumber(
    analysis.tasks.find((task) => task.tool === "train_models"),
    "testAccuracy",
  );
  if (accuracy === undefined) return finding(analysis, i18n);
  return t("{model} predicts {target} and is right {score} of the time", {
    model,
    target,
    score: fmt.formatPercent(accuracy * 100),
  });
}
