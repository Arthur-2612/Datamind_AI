import type { Locale } from "@/i18n/locale";

/** O idioma da tela vira a convenção do Intl: português usa o padrão do Brasil. */
function intl(locale: Locale): string {
  return locale === "pt" ? "pt-BR" : "en";
}

const UNITS: [Intl.RelativeTimeFormatUnit, number][] = [
  ["year", 365 * 24 * 3600],
  ["month", 30 * 24 * 3600],
  ["day", 24 * 3600],
  ["hour", 3600],
  ["minute", 60],
];

export function formatRelativeTime(
  iso: string,
  now: Date = new Date(),
  locale: Locale = "en",
): string {
  const relative = new Intl.RelativeTimeFormat(intl(locale), { numeric: "auto" });
  const seconds = Math.round((new Date(iso).getTime() - now.getTime()) / 1000);
  for (const [unit, size] of UNITS) {
    if (Math.abs(seconds) >= size) return relative.format(Math.round(seconds / size), unit);
  }
  return locale === "pt" ? "agora mesmo" : "just now";
}

export function formatBytes(bytes: number, locale: Locale = "en"): string {
  const units = ["bytes", "KB", "MB", "GB", "TB"];
  let value = bytes;
  let unit = 0;
  while (value >= 1024 && unit < units.length - 1) {
    value /= 1024;
    unit += 1;
  }
  const digits = unit === 0 || Number.isInteger(value) ? 0 : 1;
  const number = new Intl.NumberFormat(intl(locale), {
    minimumFractionDigits: digits,
    maximumFractionDigits: digits,
  }).format(value);
  return `${number} ${unit === 0 && locale === "pt" ? "bytes" : units[unit]}`;
}

export function formatInteger(value: number, locale: Locale = "en"): string {
  return new Intl.NumberFormat(intl(locale)).format(value);
}

/** A readable device label from a User-Agent string, e.g. "Firefox on Linux". */
export function describeUserAgent(
  userAgent: string | null | undefined,
  locale: Locale = "en",
): string {
  const unknown = locale === "pt" ? "Dispositivo desconhecido" : "Unknown device";
  if (!userAgent) return unknown;
  const browser = /Edg\//.test(userAgent)
    ? "Edge"
    : /OPR\//.test(userAgent)
      ? "Opera"
      : /Firefox\//.test(userAgent)
        ? "Firefox"
        : /Chrome\//.test(userAgent)
          ? "Chrome"
          : /Safari\//.test(userAgent)
            ? "Safari"
            : null;
  const os = /Android/.test(userAgent)
    ? "Android"
    : /iPhone|iPad/.test(userAgent)
      ? "iOS"
      : /Windows/.test(userAgent)
        ? "Windows"
        : /Mac OS X|Macintosh/.test(userAgent)
          ? "macOS"
          : /Linux/.test(userAgent)
            ? "Linux"
            : null;
  if (browser && os) return locale === "pt" ? `${browser} no ${os}` : `${browser} on ${os}`;
  return browser ?? os ?? unknown;
}

/**
 * Número de uma estatística, com casas decimais suficientes para ler sem
 * esconder valores pequenos: 1234.5678 -> "1,234.57" e 0.000123 -> "0.000123".
 */
export function formatNumber(value: number, locale: Locale = "en"): string {
  // Números minúsculos (p-valores como 1e-58) em notação científica: com
  // casas decimais normais viraria uma fila de zeros ilegível.
  if (value !== 0 && Math.abs(value) < 0.0001) {
    const text = value.toExponential(2);
    return locale === "pt" ? text.replace(".", ",") : text;
  }
  if (value !== 0 && Math.abs(value) < 1) {
    return new Intl.NumberFormat(intl(locale), { maximumSignificantDigits: 3 }).format(value);
  }
  return new Intl.NumberFormat(intl(locale), { maximumFractionDigits: 2 }).format(value);
}

/** Porcentagem já calculada (0 a 100), ex.: 12.345 -> "12.3%". */
export function formatPercent(value: number, locale: Locale = "en"): string {
  return `${new Intl.NumberFormat(intl(locale), { maximumFractionDigits: 1 }).format(value)}%`;
}

/** Data e hora curtas, ex.: "Jan 5, 2026". */
export function formatDate(iso: string, locale: Locale = "en"): string {
  return new Intl.DateTimeFormat(intl(locale), { dateStyle: "medium" }).format(new Date(iso));
}

/** Hora com segundos, ex.: "6:21:35 PM". */
export function formatClockTime(iso: string, locale: Locale = "en"): string {
  return new Intl.DateTimeFormat(intl(locale), { timeStyle: "medium" }).format(new Date(iso));
}

/** Duração legível: "850 ms", "4.2 s", "2 min 5 s". */
export function formatDuration(ms: number, locale: Locale = "en"): string {
  if (ms < 1000) return `${Math.round(ms)} ms`;
  const seconds = ms / 1000;
  if (seconds < 60) {
    const text = seconds < 10 ? seconds.toFixed(1) : String(Math.round(seconds));
    return `${locale === "pt" ? text.replace(".", ",") : text} s`;
  }
  const minutes = Math.floor(seconds / 60);
  const rest = Math.round(seconds - minutes * 60);
  return rest > 0 ? `${minutes} min ${rest} s` : `${minutes} min`;
}

/**
 * As mesmas funções, já presas ao idioma da tela. Os componentes recebem este
 * objeto de `useI18n()` e chamam `fmt.formatInteger(n)`.
 */
export function createFormatters(locale: Locale) {
  return {
    formatRelativeTime: (iso: string, now?: Date) => formatRelativeTime(iso, now, locale),
    formatBytes: (bytes: number) => formatBytes(bytes, locale),
    formatInteger: (value: number) => formatInteger(value, locale),
    describeUserAgent: (userAgent: string | null | undefined) =>
      describeUserAgent(userAgent, locale),
    formatNumber: (value: number) => formatNumber(value, locale),
    formatPercent: (value: number) => formatPercent(value, locale),
    formatDate: (iso: string) => formatDate(iso, locale),
    formatClockTime: (iso: string) => formatClockTime(iso, locale),
    formatDuration: (ms: number) => formatDuration(ms, locale),
  };
}

export type Formatters = ReturnType<typeof createFormatters>;
