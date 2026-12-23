import type { LucideIcon } from "lucide-react";

import { cn } from "@/lib/cn";

/**
 * Título de seção com ícone, o mesmo em todas as telas. O ícone ajuda a achar a
 * seção de relance; é decorativo, por isso fica escondido dos leitores de tela.
 */
export function SectionHeading({
  id,
  icon: Icon,
  children,
  className,
}: {
  id?: string;
  icon: LucideIcon;
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <h2
      id={id}
      className={cn(
        "flex items-center gap-3 type-display text-lg font-semibold text-fg",
        className,
      )}
    >
      <Icon aria-hidden strokeWidth={1.75} className="size-5 shrink-0 text-primary" />
      {children}
    </h2>
  );
}
