import { cn } from "@/lib/cn";

/**
 * O "D" do DataMind: o lado esquerdo se desfaz em quadradinhos (os dados
 * brutos) e uma linha de gráfico sobe por dentro (o que o sistema calcula).
 * O mesmo desenho serve de marca pequena e de marca d'água grande.
 */
export function LogoMark({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 40 40" aria-hidden className={cn("size-6 shrink-0", className)} fill="none">
      {/* Os quadradinhos: ficam mais claros à medida que se afastam do D. */}
      <rect x="11" y="6" width="5" height="5" rx="0.75" className="fill-primary" />
      <rect x="5" y="9" width="4" height="4" rx="0.75" className="fill-primary" opacity="0.7" />
      <rect x="11" y="14" width="4" height="4" rx="0.75" className="fill-primary" opacity="0.85" />
      <rect x="2" y="17" width="3" height="3" rx="0.6" className="fill-primary" opacity="0.45" />
      <rect x="7" y="21" width="3.5" height="3.5" rx="0.6" className="fill-primary" opacity="0.6" />
      {/* O arco do D. */}
      <path
        d="M19 6h3.5C30.5 6 36 12.3 36 20s-5.5 14-13.5 14H14"
        stroke="currentColor"
        strokeWidth="4.5"
        strokeLinecap="round"
        className="text-primary"
      />
      {/* A linha de gráfico subindo. */}
      <path
        d="M12 27.5 17.5 21l4.5 3.5 6-9"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
        className="text-fg"
      />
      <circle cx="17.5" cy="21" r="2" className="fill-fg" />
      <circle cx="22" cy="24.5" r="2" className="fill-fg" />
      <circle cx="28" cy="15.5" r="2" className="fill-fg" />
    </svg>
  );
}

export function Logo({ collapsed = false }: { collapsed?: boolean }) {
  return (
    <span className="flex items-center gap-2.5 text-fg">
      <LogoMark className="size-8" />
      {collapsed ? (
        <span className="sr-only">DataMind AI</span>
      ) : (
        <span className="type-display text-lg font-semibold">
          Data
          <span className="text-primary">Mind</span>
        </span>
      )}
    </span>
  );
}
