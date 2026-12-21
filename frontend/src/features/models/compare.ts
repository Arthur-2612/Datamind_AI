/**
 * Comparação de modelos (ADR-0018, item 8).
 *
 * Só junta métricas que o treino já calculou: nada é recalculado aqui. O
 * sentido de cada métrica (maior ou menor é melhor) vem do servidor.
 */
import type { Model } from "./api";

export interface MetricRow {
  name: string;
  higherIsBetter: boolean;
  /** Um valor por modelo, na ordem recebida; sem valor = o modelo não tem essa métrica. */
  values: (number | undefined)[];
  /** Posições dos modelos com o melhor valor. Vazio quando todos empatam. */
  best: Set<number>;
}

export function compareModels(models: readonly Model[]): MetricRow[] {
  const names: string[] = [];
  const directions = new Map<string, boolean>();
  for (const model of models) {
    for (const metric of model.metrics) {
      if (!directions.has(metric.name)) {
        names.push(metric.name);
        directions.set(metric.name, metric.higher_is_better);
      }
    }
  }

  return names.map((name) => {
    const higherIsBetter = directions.get(name)!;
    const values = models.map((m) => m.metrics.find((metric) => metric.name === name)?.value);
    const present = values.filter((v): v is number => v !== undefined);
    const top = higherIsBetter ? Math.max(...present) : Math.min(...present);
    const best = new Set<number>();
    if (present.length > 1 && !present.every((v) => v === top)) {
      values.forEach((v, index) => {
        if (v === top) best.add(index);
      });
    }
    return { name, higherIsBetter, values, best };
  });
}

/** Modelos treinados com dados diferentes: as métricas não se comparam diretamente. */
export function differentData(models: readonly Model[]): boolean {
  return new Set(models.map((m) => m.dataset_version_id)).size > 1;
}

/** Só modelos do mesmo tipo de problema podem ser comparados. */
export function canCompareWith(selected: readonly Model[], candidate: Model): boolean {
  return selected.length === 0 || selected[0]!.problem_type === candidate.problem_type;
}
