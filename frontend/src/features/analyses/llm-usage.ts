/**
 * Textos sobre o uso do modelo de linguagem numa análise (ADR-0019).
 *
 * Os números vêm prontos da API. Quando ela devolve `null` (o provedor não
 * informou os tokens ou não há preço configurado), o texto diz isso em vez de
 * mostrar um número.
 */
import { ENGLISH, type I18n } from "@/i18n";

import type { AnalysisDetail } from "./api";

type Usage = NonNullable<AnalysisDetail["llm_usage"]>;
type Tools = Pick<I18n, "t" | "fmt">;

function times(calls: number, { t, fmt }: Tools): string {
  return calls === 1 ? t("once") : t("{count} times", { count: fmt.formatInteger(calls) });
}

/** Frase do topo da análise. `null` quando o LLM não foi usado. */
export function usageText(
  usage: AnalysisDetail["llm_usage"],
  budget: number | null | undefined,
  i18n: Tools = ENGLISH,
): string | null {
  const { t, fmt } = i18n;
  if (!usage) return null;
  const called = t("The language model was called {times}", { times: times(usage.calls, i18n) });
  if (usage.input_tokens === null || usage.output_tokens === null) {
    return `${called}. ${t("The provider did not report token counts, so tokens and cost are unknown.")}`;
  }
  const counts = {
    input: fmt.formatInteger(usage.input_tokens),
    output: fmt.formatInteger(usage.output_tokens),
  };
  const tokens = budget
    ? t("{called} and used {input} input and {output} output tokens of a {budget}-token budget.", {
        called,
        ...counts,
        budget: fmt.formatInteger(budget),
      })
    : t("{called} and used {input} input and {output} output tokens.", { called, ...counts });
  const cost =
    usage.estimated_cost_usd === null
      ? t("There is no cost estimate because no price is configured for this model.")
      : t("Estimated cost: ${cost}.", { cost: fmt.formatNumber(usage.estimated_cost_usd) });
  return `${tokens} ${cost}`;
}

/** Tokens de um passo, ex.: "1,000 input and 200 output tokens". */
export function stepUsageText(
  usage: Usage | null | undefined,
  i18n: Tools = ENGLISH,
): string | null {
  if (!usage || usage.input_tokens === null || usage.output_tokens === null) return null;
  return i18n.t("{input} input and {output} output tokens", {
    input: i18n.fmt.formatInteger(usage.input_tokens),
    output: i18n.fmt.formatInteger(usage.output_tokens),
  });
}
