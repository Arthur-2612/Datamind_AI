/**
 * Textos sobre o uso do modelo de linguagem numa análise (ADR-0019).
 *
 * Os números vêm prontos da API. Quando ela devolve `null` (o provedor não
 * informou os tokens ou não há preço configurado), o texto diz isso em vez de
 * mostrar um número.
 */
import { formatNumber } from "@/lib/format";

import type { AnalysisDetail } from "./api";

type Usage = NonNullable<AnalysisDetail["llm_usage"]>;

const integer = new Intl.NumberFormat("en");

function times(calls: number): string {
  return calls === 1 ? "once" : `${integer.format(calls)} times`;
}

/** Frase do topo da análise. `null` quando o LLM não foi usado. */
export function usageText(
  usage: AnalysisDetail["llm_usage"],
  budget: number | null | undefined,
): string | null {
  if (!usage) return null;
  const called = `The language model was called ${times(usage.calls)}`;
  if (usage.input_tokens === null || usage.output_tokens === null) {
    return `${called}. The provider did not report token counts, so tokens and cost are unknown.`;
  }
  const tokens =
    `${called} and used ${integer.format(usage.input_tokens)} input and ` +
    `${integer.format(usage.output_tokens)} output tokens` +
    (budget ? ` of a ${integer.format(budget)}-token budget.` : ".");
  const cost =
    usage.estimated_cost_usd === null
      ? "There is no cost estimate because no price is configured for this model."
      : `Estimated cost: $${formatNumber(usage.estimated_cost_usd)}.`;
  return `${tokens} ${cost}`;
}

/** Tokens de um passo, ex.: "1,000 input and 200 output tokens". */
export function stepUsageText(usage: Usage | null | undefined): string | null {
  if (!usage || usage.input_tokens === null || usage.output_tokens === null) return null;
  return `${integer.format(usage.input_tokens)} input and ${integer.format(usage.output_tokens)} output tokens`;
}
