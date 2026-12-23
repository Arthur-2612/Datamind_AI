"use client";

import { useI18n, type Locale } from "@/i18n";
import { cn } from "@/lib/cn";

// Cada idioma aparece com a sigla e, para leitores de tela, o nome por extenso.
const OPTIONS: { locale: Locale; short: string; name: "English" | "Portuguese" }[] = [
  { locale: "en", short: "EN", name: "English" },
  { locale: "pt", short: "PT", name: "Portuguese" },
];

/** Dois botões, EN e PT; o idioma atual fica marcado. */
export function LanguageSwitcher({ className }: { className?: string }) {
  const { locale, setLocale, t } = useI18n();
  return (
    <div
      role="group"
      aria-label={t("Language")}
      className={cn(
        "inline-flex h-8 items-center rounded-full border border-border bg-surface p-0.5 text-sm",
        className,
      )}
    >
      {OPTIONS.map((option) => {
        const active = option.locale === locale;
        return (
          <button
            key={option.locale}
            type="button"
            lang={option.locale === "pt" ? "pt-BR" : "en"}
            aria-pressed={active}
            onClick={() => setLocale(option.locale)}
            className={cn(
              "h-full rounded-full px-2.5 font-medium transition-colors duration-150",
              active ? "bg-primary text-primary-fg" : "text-fg-muted hover:text-fg",
            )}
          >
            {/* O nome acessível começa pela sigla visível (WCAG 2.5.3) e diz o idioma por extenso. */}
            {option.short}
            <span className="sr-only"> ({t(option.name)})</span>
          </button>
        );
      })}
    </div>
  );
}
