import type { LucideIcon } from "lucide-react";

import { cn } from "@/lib/cn";

interface EmptyStateProps {
  icon?: LucideIcon;
  title: string;
  description?: React.ReactNode;
  /** The next step, usually a primary button. */
  action?: React.ReactNode;
  className?: string;
  /**
   * Nível do título. Use 1 quando o estado vazio é o conteúdo inteiro da
   * página (ex.: "Project not found"), para a página ter um título principal.
   */
  headingLevel?: 1 | 2;
}

export function EmptyState({
  icon: Icon,
  title,
  description,
  action,
  className,
  headingLevel = 2,
}: EmptyStateProps) {
  const Heading = headingLevel === 1 ? "h1" : "h2";
  return (
    <div
      className={cn(
        "flex flex-col items-start gap-3 rounded-lg border border-dashed border-border-strong px-6 py-10 sm:items-center sm:text-center",
        className,
      )}
    >
      {Icon ? <Icon aria-hidden className="size-5 text-fg-muted" /> : null}
      <div className="grid max-w-md gap-1">
        <Heading className="text-md font-semibold text-fg">{title}</Heading>
        {description ? <p className="text-base text-fg-muted">{description}</p> : null}
      </div>
      {action ? <div className="mt-1">{action}</div> : null}
    </div>
  );
}
