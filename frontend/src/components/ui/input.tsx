import { cn } from "@/lib/cn";

export const fieldBase =
  "w-full min-w-0 rounded-md border border-border-strong bg-bg-subtle px-3 text-base text-fg transition-[color,border-color,box-shadow,background-color] duration-300 ease-[var(--ease-out-expo)] placeholder:text-fg-faint hover:border-fg-faint focus-visible:border-primary focus-visible:bg-surface focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-focus/20 disabled:cursor-not-allowed disabled:opacity-50 aria-invalid:border-danger aria-invalid:focus-visible:ring-danger/30";

export function Input({ className, type = "text", ...props }: React.ComponentProps<"input">) {
  return <input type={type} className={cn(fieldBase, "h-9", className)} {...props} />;
}
