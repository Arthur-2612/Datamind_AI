"use client";

import { createContext, useCallback, useContext, useMemo, useState } from "react";

import type { MessageKey } from "@/i18n/pt";
import { translate, type MessageParams } from "@/i18n/translate";
import { htmlLang, LOCALE_COOKIE, type Locale } from "@/i18n/locale";
import { createFormatters, type Formatters } from "@/lib/format";

export type { MessageKey } from "@/i18n/pt";
export type { Locale } from "@/i18n/locale";
export type { MessageParams } from "@/i18n/translate";
export { translate } from "@/i18n/translate";

export interface I18n {
  locale: Locale;
  setLocale: (locale: Locale) => void;
  t: (key: MessageKey, params?: MessageParams) => string;
  /**
   * Para textos que podem não estar no dicionário (ex.: o nome de um agente
   * novo que o backend mandou): traduz se souber, senão devolve igual.
   */
  tx: (text: string, params?: MessageParams) => string;
  fmt: Formatters;
}

// Fora do provedor (por exemplo, em testes de um componente sozinho), a tela
// fica em inglês e a troca de idioma não faz nada.
/** Tradutor em inglês, fora do React (testes e valores padrão). */
export const ENGLISH: I18n = {
  locale: "en",
  setLocale: () => {},
  t: (key, params) => translate("en", key, params),
  tx: (text, params) => translate("en", text as MessageKey, params),
  fmt: createFormatters("en"),
};

const I18nContext = createContext<I18n>(ENGLISH);

export function LocaleProvider({
  initialLocale,
  onChange,
  children,
}: {
  initialLocale: Locale;
  /** Chamado depois da troca, com o cookie já gravado (ex.: buscar os dados de novo). */
  onChange?: (locale: Locale) => void;
  children: React.ReactNode;
}) {
  const [locale, setLocaleState] = useState(initialLocale);

  const setLocale = useCallback(
    (next: Locale) => {
      setLocaleState(next);
      document.documentElement.lang = htmlLang(next);
      // Um ano. O servidor e a API leem o cookie: a próxima página e os
      // resultados das análises já chegam no idioma certo.
      document.cookie = `${LOCALE_COOKIE}=${next}; path=/; max-age=31536000; samesite=lax`;
      onChange?.(next);
    },
    [onChange],
  );

  const value = useMemo<I18n>(
    () => ({
      locale,
      setLocale,
      t: (key, params) => translate(locale, key, params),
      tx: (text, params) => translate(locale, text as MessageKey, params),
      fmt: createFormatters(locale),
    }),
    [locale, setLocale],
  );

  return <I18nContext.Provider value={value}>{children}</I18nContext.Provider>;
}

export function useI18n(): I18n {
  return useContext(I18nContext);
}
