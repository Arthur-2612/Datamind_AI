import type { Locale } from "@/i18n/locale";
import { pt, type MessageKey } from "@/i18n/pt";

/** Valores que entram no texto no lugar de `{nome}`. */
export type MessageParams = Record<string, string | number>;

/**
 * Traduz uma chave. O texto em inglês é a própria chave, então o dicionário
 * só existe para o português (`pt.ts`). `{nome}` é trocado pelo parâmetro.
 */
export function translate(locale: Locale, key: MessageKey, params?: MessageParams): string {
  const text = locale === "pt" ? (pt[key] ?? key) : key;
  if (!params) return text;
  return text.replace(/\{(\w+)\}/g, (match, name: string) =>
    name in params ? String(params[name]) : match,
  );
}
