import { cookies, headers } from "next/headers";

import { LOCALE_COOKIE, pickLocale, type Locale } from "@/i18n/locale";
import type { MessageKey } from "@/i18n/pt";
import { translate } from "@/i18n/translate";

/** O idioma desta requisição: o cookie da escolha, senão o idioma do navegador. */
export async function getLocale(): Promise<Locale> {
  const [cookieStore, headerList] = await Promise.all([cookies(), headers()]);
  return pickLocale(cookieStore.get(LOCALE_COOKIE)?.value, headerList.get("accept-language"));
}

/** Título da aba do navegador no idioma da requisição. */
export async function pageMetadata(title: MessageKey) {
  return { title: translate(await getLocale(), title) };
}
