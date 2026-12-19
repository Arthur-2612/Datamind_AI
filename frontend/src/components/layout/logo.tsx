import { cn } from "@/lib/cn";

/** Three agent nodes feeding one result: the product in a 20px mark. */
export function LogoMark({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 20 20" aria-hidden className={cn("size-5 shrink-0", className)} fill="none">
      <path
        d="M4 5h4.5M4 15h4.5M8.5 5 12 10M8.5 15 12 10M4 10h8"
        stroke="currentColor"
        strokeWidth="1.5"
        strokeLinecap="round"
        className="text-fg-muted"
      />
      <circle cx="4" cy="5" r="1.75" className="fill-fg-muted" />
      <circle cx="4" cy="10" r="1.75" className="fill-fg-muted" />
      <circle cx="4" cy="15" r="1.75" className="fill-fg-muted" />
      <circle cx="15" cy="10" r="3" className="fill-primary" />
    </svg>
  );
}

export function Logo({ collapsed = false }: { collapsed?: boolean }) {
  return (
    <span className="flex items-center gap-2.5 text-fg">
      <LogoMark />
      {collapsed ? (
        <span className="sr-only">DataMind AI</span>
      ) : (
        <span className="text-md font-semibold tracking-tight">DataMind</span>
      )}
    </span>
  );
}
