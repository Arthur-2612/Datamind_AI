"use client";

import * as TabsPrimitive from "@radix-ui/react-tabs";

import { cn } from "@/lib/cn";

export const Tabs = TabsPrimitive.Root;

export function TabsList({ className, ...props }: React.ComponentProps<typeof TabsPrimitive.List>) {
  return (
    <TabsPrimitive.List
      className={cn("flex items-center gap-6 border-b border-border", className)}
      {...props}
    />
  );
}

export function TabsTrigger({
  className,
  ...props
}: React.ComponentProps<typeof TabsPrimitive.Trigger>) {
  return (
    <TabsPrimitive.Trigger
      className={cn(
        // O traço da aba ativa cresce do centro (scale-x) com efeito de mola; ao passar
        // o ponteiro numa aba inativa, aparece um traço fraco como prévia.
        "relative -mb-px inline-flex h-10 items-center gap-2 rounded-t-sm text-base font-medium text-fg-muted transition-colors hover:text-fg focus-visible:outline-offset-0 disabled:pointer-events-none disabled:opacity-50 data-[state=active]:text-fg [&_svg]:size-4",
        "after:absolute after:inset-x-0 after:-bottom-px after:h-0.5 after:origin-center after:scale-x-0 after:rounded-full after:bg-border-strong after:transition-transform after:duration-500 after:ease-[var(--ease-spring)] hover:after:scale-x-50 data-[state=active]:after:scale-x-100 data-[state=active]:after:bg-primary",
        className,
      )}
      {...props}
    />
  );
}

export function TabsContent({
  className,
  ...props
}: React.ComponentProps<typeof TabsPrimitive.Content>) {
  return (
    <TabsPrimitive.Content
      className={cn("pt-4 focus-visible:outline-none", className)}
      {...props}
    />
  );
}
