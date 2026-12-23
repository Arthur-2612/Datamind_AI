import { describe, expect, it } from "vitest";

import { pickLocale } from "@/i18n/locale";
import { pt } from "@/i18n/pt";
import { translate } from "@/i18n/translate";
import { createFormatters } from "@/lib/format";

describe("pt dictionary", () => {
  it("translates every text and keeps the same {placeholders}", () => {
    const placeholders = (text: string) => [...text.matchAll(/\{(\w+)\}/g)].map((m) => m[1]).sort();
    for (const [english, portuguese] of Object.entries(pt)) {
      expect(portuguese.trim(), english).not.toBe("");
      expect(placeholders(portuguese), english).toEqual(placeholders(english));
    }
  });
});

describe("translate", () => {
  it("uses the key as the English text and fills placeholders", () => {
    expect(translate("en", "Use at least {count} characters.", { count: 10 })).toBe(
      "Use at least 10 characters.",
    );
    expect(translate("pt", "Use at least {count} characters.", { count: 10 })).toBe(
      "Use pelo menos 10 caracteres.",
    );
  });
});

describe("pickLocale", () => {
  it("prefers the saved choice, then the browser language", () => {
    expect(pickLocale("en", "pt-BR,pt;q=0.9")).toBe("en");
    expect(pickLocale(undefined, "pt-BR,pt;q=0.9")).toBe("pt");
    expect(pickLocale("xx", "fr-FR")).toBe("en");
    expect(pickLocale(undefined, null)).toBe("en");
  });
});

describe("formatters", () => {
  it("follow Brazilian conventions in Portuguese", () => {
    const fmt = createFormatters("pt");
    expect(fmt.formatInteger(1234567)).toBe("1.234.567");
    expect(fmt.formatNumber(1234.567)).toBe("1.234,57");
    expect(fmt.formatBytes(20582)).toBe("20,1 KB");
    expect(createFormatters("en").formatNumber(1234.567)).toBe("1,234.57");
  });
});
