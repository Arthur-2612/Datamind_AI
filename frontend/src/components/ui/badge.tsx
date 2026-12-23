import { cva, type VariantProps } from "class-variance-authority";

import { cn } from "@/lib/cn";

export const badgeVariants = cva(
  // O ponto colorido repete o tom do selo; o texto continua dizendo o status
  // (a cor nunca é a única informação).
  "inline-flex items-center gap-1.5 rounded-full px-2 py-0.5 text-xs font-medium whitespace-nowrap [&_svg]:size-3",
  {
    variants: {
      tone: {
        neutral: "bg-surface-raised text-fg-muted ring-1 ring-border ring-inset",
        info: "bg-primary-subtle text-primary before:size-1.5 before:rounded-full before:bg-current",
        success:
          "bg-success-subtle text-success before:size-1.5 before:rounded-full before:bg-current",
        warning:
          "bg-warning-subtle text-warning before:size-1.5 before:rounded-full before:bg-current",
        danger:
          "bg-danger-subtle text-danger before:size-1.5 before:rounded-full before:bg-current",
      },
    },
    defaultVariants: { tone: "neutral" },
  },
);

export function Badge({
  className,
  tone,
  ...props
}: React.ComponentProps<"span"> & VariantProps<typeof badgeVariants>) {
  return <span className={cn(badgeVariants({ tone }), className)} {...props} />;
}
