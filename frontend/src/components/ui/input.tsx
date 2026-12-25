import { cn } from "@/lib/cn";

// O contorno (border-strong) passa de 3:1 contra o fundo: o campo é reconhecível sem depender da cor.
export const fieldBase =
  "w-full min-w-0 rounded-d border-2 border-border-strong bg-bg pr-4 pl-3 text-md text-fg transition-[color,border-color,background-color] duration-200 ease-standard placeholder:text-fg-faint hover:border-fg-muted focus-visible:border-focus focus-visible:outline-none disabled:cursor-not-allowed disabled:opacity-50 aria-invalid:border-danger";

export function Input({ className, type = "text", ...props }: React.ComponentProps<"input">) {
  return <input type={type} className={cn(fieldBase, "h-11", className)} {...props} />;
}
