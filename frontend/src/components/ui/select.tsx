import { ChevronDown } from "lucide-react";

import { fieldBase } from "@/components/ui/input";
import { cn } from "@/lib/cn";

/** Native select: correct keyboard, screen-reader and mobile behaviour for free. */
export function Select({ className, children, ...props }: React.ComponentProps<"select">) {
  return (
    <div className="relative">
      <select className={cn(fieldBase, "h-11 appearance-none pr-10", className)} {...props}>
        {children}
      </select>
      <ChevronDown
        aria-hidden
        className="pointer-events-none absolute top-1/2 right-4 size-4 -translate-y-1/2 text-fg-muted"
      />
    </div>
  );
}
