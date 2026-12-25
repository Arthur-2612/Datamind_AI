import { useId } from "react";

import { cn } from "@/lib/cn";

// Os quadradinhos soltos: x, y, lado, cor (degraus da viridis) e para onde vão ao espalhar.
const LOOSE = [
  { x: 11, y: 6, side: 5, fill: "#1f9e89", dx: "-1.5px", dy: "-1.5px" },
  { x: 5, y: 9, side: 4, fill: "#31688e", dx: "-2px", dy: "0px" },
  { x: 11, y: 14, side: 4, fill: "#26828e", dx: "-1px", dy: "1px" },
  { x: 2, y: 17, side: 3, fill: "#7a3fa0", dx: "-2.5px", dy: "0.5px" },
  { x: 7, y: 21, side: 3.5, fill: "#3e6fa0", dx: "-1.5px", dy: "2px" },
];

/**
 * O "D" do DataMind: o lado esquerdo se desfaz em quadradinhos (os dados
 * brutos) e uma linha de gráfico sobe por dentro (o que o sistema calcula).
 * As cores são as da escala viridis e não mudam com o tema; a linha usa a cor
 * do texto. O campo do fundo monta este mesmo desenho (field/logo-shape.ts).
 */
export function LogoMark({ className }: { className?: string }) {
  // O logo aparece mais de uma vez na página; cada gradiente precisa de um id só seu.
  const gradient = useId();
  return (
    <svg
      viewBox="0 0 40 40"
      aria-hidden
      className={cn("logo-mark size-6 shrink-0 text-fg", className)}
      fill="none"
    >
      <defs>
        <linearGradient id={gradient} x1="14" y1="6" x2="30" y2="35" gradientUnits="userSpaceOnUse">
          <stop stopColor="#1f9e89" />
          <stop offset="0.5" stopColor="#6dcd59" />
          <stop offset="1" stopColor="#fde725" />
        </linearGradient>
      </defs>
      {LOOSE.map(({ x, y, side, fill, dx, dy }) => (
        <rect
          key={`${x}-${y}`}
          style={{ "--dx": dx, "--dy": dy } as React.CSSProperties}
          x={x}
          y={y}
          width={side}
          height={side}
          rx="0.7"
          fill={fill}
        />
      ))}
      {/* O arco do D. */}
      <path
        d="M19 6h3.5C30.5 6 36 12.3 36 20s-5.5 14-13.5 14H14"
        stroke={`url(#${gradient})`}
        strokeWidth="4.5"
        strokeLinecap="round"
      />
      {/* A linha de gráfico subindo. */}
      <path
        d="M12 27.5 17.5 21l4.5 3.5 6-9"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <circle cx="17.5" cy="21" r="2" fill="currentColor" />
      <circle cx="22" cy="24.5" r="2" fill="currentColor" />
      <circle cx="28" cy="15.5" r="2" fill="currentColor" />
    </svg>
  );
}

export function Logo({ collapsed = false }: { collapsed?: boolean }) {
  return (
    <span className="flex items-center gap-2.5 text-current">
      <LogoMark className="size-9 text-current md:size-10" />
      {collapsed ? null : <span className="type-display text-md md:text-lg">DataMind</span>}
    </span>
  );
}
