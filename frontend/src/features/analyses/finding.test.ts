import { readFileSync } from "node:fs";
import { join } from "node:path";

import { describe, expect, it } from "vitest";

import { ENGLISH } from "@/i18n";
import { translate } from "@/i18n/translate";
import { createFormatters } from "@/lib/format";

import type { AnalysisTask, AnalysisType, ResultValue } from "./api";
import { FACT, finding } from "./finding";

const PORTUGUESE = {
  t: ((key, params) => translate("pt", key, params)) as typeof ENGLISH.t,
  fmt: createFormatters("pt"),
};

function task(tool: string, facts: Record<string, ResultValue>): AnalysisTask {
  return {
    tool,
    result: { facts: Object.entries(facts).map(([label, value]) => ({ label, value })) },
  } as unknown as AnalysisTask;
}

const analysis = (analysis_type: AnalysisType, ...tasks: AnalysisTask[]) => ({
  analysis_type,
  tasks,
});

describe("finding", () => {
  it.each([
    [
      analysis("machine_learning", task("train_models", { Target: "price", "Test R²": 0.91 })),
      "Predicts price with an R² of 0.91",
    ],
    [
      analysis("machine_learning", task("train_models", { Target: "churn", "Test accuracy": 0.8 })),
      "Predicts churn and is right 80% of the time",
    ],
    [
      analysis("machine_learning", task("clustering", { "Groups found": 4 })),
      "4 groups of similar rows",
    ],
    [
      analysis(
        "anomaly_detection",
        task("iqr_outliers", { Method: "IQR fences", "Anomalies found": 206 }),
        task("isolation_forest", { Method: "Isolation Forest", "Anomalies found": 52 }),
      ),
      "52 unusual rows by Isolation Forest",
    ],
    [
      analysis(
        "statistical",
        task("normality_test", { "Columns tested": 5, "Columns that look normal": 0 }),
      ),
      "None of the 5 columns looks normal",
    ],
    [
      analysis(
        "exploratory",
        task("correlation", { "Strongest pair": "a and b", "Strongest correlation": 0.72 }),
      ),
      "Strongest pair: a and b (0.72)",
    ],
    [
      analysis(
        "data_quality",
        task("missing_values", { "Empty cells": 58 }),
        task("duplicate_rows", { "Repeated rows": 7 }),
      ),
      "58 empty cells and 7 repeated rows",
    ],
  ])("summarizes %#", (input, expected) => {
    expect(finding(input, ENGLISH)).toBe(expected);
  });

  it("does not write a plural for a single thing", () => {
    const normality = (tested: number, normal: number) =>
      analysis(
        "statistical",
        task("normality_test", { "Columns tested": tested, "Columns that look normal": normal }),
      );
    expect(finding(normality(1, 0), PORTUGUESE)).toBe("A única coluna testada não parece normal");
    expect(finding(normality(1, 1), PORTUGUESE)).toBe("A única coluna testada parece normal");
    expect(finding(normality(5, 1), PORTUGUESE)).toBe("1 de 5 colunas parece normal");
    expect(finding(normality(5, 3), PORTUGUESE)).toBe("3 de 5 colunas parecem normais");

    const quality = analysis(
      "data_quality",
      task("missing_values", { "Empty cells": 1 }),
      task("duplicate_rows", { "Repeated rows": 0 }),
    );
    expect(finding(quality, PORTUGUESE)).toBe("1 célula vazia e 0 linhas repetidas");

    const detection = analysis(
      "anomaly_detection",
      task("isolation_forest", { Method: "Isolation Forest", "Anomalies found": 1 }),
    );
    expect(finding(detection, PORTUGUESE)).toBe("1 linha incomum pelo Isolation Forest");
  });

  it("reads the facts of a result that arrived in Portuguese", () => {
    const input = analysis(
      "machine_learning",
      task("train_models", { Alvo: "preco", "R² no teste": 0.911 }),
    );
    expect(finding(input, PORTUGUESE)).toBe("Prevê preco com R² de 0,911");
  });

  it("stays silent when the facts are not there", () => {
    expect(finding(analysis("exploratory"), ENGLISH)).toBeNull();
    expect(finding(analysis("statistical", task("normality_test", {})), ENGLISH)).toBeNull();
  });

  // A API não manda um código para cada fato (ADR-0022): se um rótulo mudar no
  // backend, este teste avisa antes de o achado sumir da tela.
  it("looks for labels that exist in the backend catalog", () => {
    const catalog = readFileSync(join(process.cwd(), "../backend/app/i18n.py"), "utf8");
    for (const [english, portuguese] of Object.values(FACT)) {
      expect(catalog).toContain(`"${english}": "${portuguese}"`);
    }
  });
});
