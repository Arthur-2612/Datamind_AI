import { cn } from "@/lib/cn";

/**
 * Três agentes alimentando um resultado: o produto numa marca de 20px. O
 * resultado é o ponto âmbar, a cor do que o sistema mediu.
 */
export function LogoMark({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 20 20" aria-hidden className={cn("size-5 shrink-0", className)} fill="none">
      <path
        d="M3.5 4.5 13 10M3.5 15.5 13 10M3.5 10H13"
        stroke="currentColor"
        strokeWidth="1.5"
        strokeLinecap="round"
        className="text-fg-faint"
      />
      <circle cx="3.5" cy="4.5" r="1.75" className="fill-fg-muted" />
      <circle cx="3.5" cy="10" r="1.75" className="fill-fg-muted" />
      <circle cx="3.5" cy="15.5" r="1.75" className="fill-fg-muted" />
      <circle cx="15" cy="10" r="3.75" className="fill-primary" />
      <circle cx="15" cy="10" r="1.25" className="fill-bg" />
    </svg>
  );
}

export function Logo({ collapsed = false }: { collapsed?: boolean }) {
  return (
    <span className="flex items-center gap-2.5 text-fg">
      <LogoMark className="size-6" />
      {collapsed ? (
        <span className="sr-only">DataMind AI</span>
      ) : (
        <span className="type-display text-lg font-semibold">DataMind</span>
      )}
    </span>
  );
}
