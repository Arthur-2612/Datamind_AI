/**
 * Os dois idiomas do site e como escolher um. Este arquivo não usa React, para
 * servir tanto ao servidor (que lê o cookie) quanto ao navegador.
 */
export type Locale = "en" | "pt";

export const LOCALES: readonly Locale[] = ["en", "pt"];

/** Cookie com a escolha da pessoa; o servidor lê para já desenhar no idioma certo. */
export const LOCALE_COOKIE = "dm-locale";

export function isLocale(value: unknown): value is Locale {
  return value === "en" || value === "pt";
}

/**
 * A escolha salva vale primeiro. Sem ela, segue o idioma do navegador
 * (cabeçalho Accept-Language): qualquer variante de português vira "pt".
 */
export function pickLocale(saved: string | undefined, acceptLanguage: string | null): Locale {
  if (isLocale(saved)) return saved;
  const first = acceptLanguage?.split(",")[0]?.trim().toLowerCase() ?? "";
  return first.startsWith("pt") ? "pt" : "en";
}

/** O valor do atributo `lang` do `<html>`, que leitores de tela usam para a pronúncia. */
export function htmlLang(locale: Locale): string {
  return locale === "pt" ? "pt-BR" : "en";
}
