"use client";

import { Skeleton } from "@/components/ui/skeleton";
import { useI18n } from "@/i18n";
import { cn } from "@/lib/cn";

interface LoadingStateProps {
  /** Announced to screen readers; the skeleton itself is decorative. */
  label?: string;
  rows?: number;
  className?: string;
}

/** Skeleton rows shaped like a list, so the layout does not jump when data arrives. */
export function LoadingState({ label, rows = 4, className }: LoadingStateProps) {
  const { t } = useI18n();
  return (
    <div role="status" aria-live="polite" className={cn("grid gap-2", className)}>
      <span className="sr-only">{label ?? t("Loading")}</span>
      {Array.from({ length: rows }, (_, i) => (
        <Skeleton key={i} className="h-10" style={{ opacity: 1 - i * (0.6 / rows) }} />
      ))}
    </div>
  );
}
