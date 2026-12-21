const relative = new Intl.RelativeTimeFormat("en", { numeric: "auto" });

const UNITS: [Intl.RelativeTimeFormatUnit, number][] = [
  ["year", 365 * 24 * 3600],
  ["month", 30 * 24 * 3600],
  ["day", 24 * 3600],
  ["hour", 3600],
  ["minute", 60],
];

export function formatRelativeTime(iso: string, now: Date = new Date()): string {
  const seconds = Math.round((new Date(iso).getTime() - now.getTime()) / 1000);
  for (const [unit, size] of UNITS) {
    if (Math.abs(seconds) >= size) return relative.format(Math.round(seconds / size), unit);
  }
  return "just now";
}

export function formatBytes(bytes: number): string {
  const units = ["bytes", "KB", "MB", "GB", "TB"];
  let value = bytes;
  let unit = 0;
  while (value >= 1024 && unit < units.length - 1) {
    value /= 1024;
    unit += 1;
  }
  const digits = unit === 0 || Number.isInteger(value) ? 0 : 1;
  return `${value.toFixed(digits)} ${units[unit]}`;
}

export function formatInteger(value: number): string {
  return new Intl.NumberFormat("en").format(value);
}

/** A readable device label from a User-Agent string, e.g. "Firefox on Linux". */
export function describeUserAgent(userAgent: string | null | undefined): string {
  if (!userAgent) return "Unknown device";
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
  if (browser && os) return `${browser} on ${os}`;
  return browser ?? os ?? "Unknown device";
}

const twoDecimals = new Intl.NumberFormat("en", { maximumFractionDigits: 2 });
const threeSignificant = new Intl.NumberFormat("en", { maximumSignificantDigits: 3 });

/**
 * Número de uma estatística, com casas decimais suficientes para ler sem
 * esconder valores pequenos: 1234.5678 -> "1,234.57" e 0.000123 -> "0.000123".
 */
export function formatNumber(value: number): string {
  // Números minúsculos (p-valores como 1e-58) em notação científica: com
  // casas decimais normais viraria uma fila de zeros ilegível.
  if (value !== 0 && Math.abs(value) < 0.0001) return value.toExponential(2);
  if (value !== 0 && Math.abs(value) < 1) return threeSignificant.format(value);
  return twoDecimals.format(value);
}

/** Porcentagem já calculada (0 a 100), ex.: 12.345 -> "12.3%". */
export function formatPercent(value: number): string {
  return `${new Intl.NumberFormat("en", { maximumFractionDigits: 1 }).format(value)}%`;
}

/** Data e hora curtas, ex.: "Jan 5, 2026". */
export function formatDate(iso: string): string {
  return new Intl.DateTimeFormat("en", { dateStyle: "medium" }).format(new Date(iso));
}

/** Hora com segundos, ex.: "6:21:35 PM". */
export function formatClockTime(iso: string): string {
  return new Intl.DateTimeFormat("en", { timeStyle: "medium" }).format(new Date(iso));
}

/** Duração legível: "850 ms", "4.2 s", "2 min 5 s". */
export function formatDuration(ms: number): string {
  if (ms < 1000) return `${Math.round(ms)} ms`;
  const seconds = ms / 1000;
  if (seconds < 60) return `${seconds < 10 ? seconds.toFixed(1) : Math.round(seconds)} s`;
  const minutes = Math.floor(seconds / 60);
  const rest = Math.round(seconds - minutes * 60);
  return rest > 0 ? `${minutes} min ${rest} s` : `${minutes} min`;
}
