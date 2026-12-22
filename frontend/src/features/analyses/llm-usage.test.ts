import { describe, expect, it } from "vitest";

import { stepUsageText, usageText } from "./llm-usage";

const usage = { calls: 3, input_tokens: 3000, output_tokens: 600, estimated_cost_usd: 0.0024 };

describe("usageText", () => {
  it("says nothing when the language model was not used", () => {
    expect(usageText(null, null)).toBeNull();
    expect(usageText(undefined, 200000)).toBeNull();
  });

  it("shows tokens, budget and the estimated cost", () => {
    expect(usageText(usage, 200000)).toBe(
      "The language model was called 3 times and used 3,000 input and 600 output tokens " +
        "of a 200,000-token budget. Estimated cost: $0.0024.",
    );
  });

  it("explains a missing price instead of showing a cost", () => {
    expect(usageText({ ...usage, calls: 1, estimated_cost_usd: null }, null)).toBe(
      "The language model was called once and used 3,000 input and 600 output tokens. " +
        "There is no cost estimate because no price is configured for this model.",
    );
  });

  it("never shows a number the provider did not report", () => {
    const text = usageText(
      { calls: 2, input_tokens: null, output_tokens: null, estimated_cost_usd: null },
      200000,
    );
    expect(text).toBe(
      "The language model was called 2 times. The provider did not report token counts, " +
        "so tokens and cost are unknown.",
    );
  });
});

describe("stepUsageText", () => {
  it("formats the tokens of one step", () => {
    expect(stepUsageText({ ...usage, calls: 1 })).toBe("3,000 input and 600 output tokens");
    expect(stepUsageText({ ...usage, input_tokens: null })).toBeNull();
    expect(stepUsageText(null)).toBeNull();
  });
});
