import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

const css = readFileSync(join(process.cwd(), "src/styles/tokens.css"), "utf8");

function themeBlock(selector: string): Record<string, string> {
  const start = css.indexOf(`${selector} {`);
  if (start === -1) throw new Error(`theme ${selector} not found`);
  const body = css.slice(start, css.indexOf("}", start));
  const tokens: Record<string, string> = {};
  for (const match of body.matchAll(/--([\w-]+):\s*(#[0-9a-f]{6})\b/gi)) {
    tokens[match[1]!] = match[2]!.toLowerCase();
  }
  return tokens;
}

function luminance(hex: string): number {
  const channels = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255);
  const [r, g, b] = channels.map((c) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r! + 0.7152 * g! + 0.0722 * b!;
}

function contrast(a: string, b: string): number {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi! + 0.05) / (lo! + 0.05);
}

const TEXT_TOKENS = ["text", "text-muted", "text-faint", "primary", "success", "warning", "danger"];
const BACKGROUNDS = ["bg", "bg-subtle", "surface"];

describe.each([
  ["dark", themeBlock('[data-theme="dark"]')],
  ["light", themeBlock('[data-theme="light"]')],
])("%s theme", (_name, tokens) => {
  it.each(TEXT_TOKENS.flatMap((fg) => BACKGROUNDS.map((bg) => [fg, bg] as const)))(
    "%s on %s meets WCAG AA (4.5:1)",
    (fg, bg) => {
      expect(contrast(tokens[fg]!, tokens[bg]!)).toBeGreaterThanOrEqual(4.5);
    },
  );

  // Marcas de gráfico são objetos gráficos: o WCAG pede 3:1 contra o fundo.
  it.each(["chart-1", "chart-2", "chart-3", "chart-4", "chart-5"])(
    "%s stands out from the surface (3:1)",
    (token) => {
      expect(contrast(tokens[token]!, tokens["surface"]!)).toBeGreaterThanOrEqual(3);
    },
  );

  it.each(["primary", "danger"])("%s button text meets WCAG AA", (token) => {
    expect(contrast(tokens[`${token}-fg`]!, tokens[token]!)).toBeGreaterThanOrEqual(4.5);
  });

  // O contorno é o que mostra onde fica um campo de texto vazio (WCAG 1.4.11).
  it.each(["bg", "surface"])("field outline stands out from %s (3:1)", (background) => {
    expect(contrast(tokens["border-strong"]!, tokens[background]!)).toBeGreaterThanOrEqual(3);
  });

  it("has ten steps for the data field, each different from the last", () => {
    const ramp = Array.from({ length: 10 }, (_, i) => tokens[`field-${i}`]);
    expect(ramp.every(Boolean)).toBe(true);
    expect(new Set(ramp).size).toBe(10);
  });
});
