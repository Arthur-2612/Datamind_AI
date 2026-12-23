import Link from "next/link";

import { cn } from "@/lib/cn";

export interface Stat {
  label: string;
  value: React.ReactNode;
  /** Quando há, o número vira um link (ex.: o total de projetos abre a lista). */
  href?: string;
}

/**
 * Leituras lado a lado, como os mostradores de um instrumento: o rótulo
 * pequeno em cima e o número grande embaixo. Os valores sempre vêm do
 * servidor; este componente só os mostra.
 */
export function StatList({
  stats,
  size = "md",
  className,
}: {
  stats: readonly Stat[];
  size?: "md" | "lg";
  className?: string;
}) {
  return (
    <dl className={cn("flex flex-wrap gap-y-4", className)}>
      {stats.map((stat) => (
        <div
          key={stat.label}
          className="grid min-w-0 gap-1 border-l border-border pr-8 pl-4 first:border-l-0 first:pl-0"
        >
          <dt className="text-sm text-fg-muted">{stat.label}</dt>
          <dd
            className={cn(
              "type-display font-semibold break-words text-fg tabular",
              size === "lg" ? "text-3xl" : "text-xl",
            )}
          >
            {stat.href ? (
              <Link
                href={stat.href}
                className="rounded-sm transition-colors duration-150 hover:text-primary"
              >
                {stat.value}
              </Link>
            ) : (
              stat.value
            )}
          </dd>
        </div>
      ))}
    </dl>
  );
}
