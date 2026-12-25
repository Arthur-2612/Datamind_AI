"use client";

import { Segmented } from "@/components/ui/segmented";
import { useI18n, type Locale } from "@/i18n";

// Cada idioma aparece com a sigla e, para leitores de tela, o nome por extenso.
const OPTIONS: { locale: Locale; short: string; name: "English" | "Portuguese" }[] = [
  { locale: "en", short: "EN", name: "English" },
  { locale: "pt", short: "PT", name: "Portuguese" },
];

/** Dois botões, EN e PT; o idioma atual fica marcado. */
export function LanguageSwitcher({ className }: { className?: string }) {
  const { locale, setLocale, t } = useI18n();
  return (
    <Segmented
      label={t("Language")}
      value={locale}
      onChange={setLocale}
      className={className}
      options={OPTIONS.map((option) => ({
        value: option.locale,
        lang: option.locale === "pt" ? "pt-BR" : "en",
        label: (
          // O nome acessível começa pela sigla visível (WCAG 2.5.3) e diz o idioma por extenso.
          <>
            {option.short}
            <span className="sr-only"> ({t(option.name)})</span>
          </>
        ),
      }))}
    />
  );
}
