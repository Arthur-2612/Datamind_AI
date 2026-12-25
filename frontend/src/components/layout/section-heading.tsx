import { cn } from "@/lib/cn";

/** Título de seção, o mesmo em todas as telas. */
export function SectionHeading({
  id,
  children,
  className,
}: {
  id?: string;
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <h2 id={id} className={cn("type-display text-lg text-fg", className)}>
      {children}
    </h2>
  );
}
