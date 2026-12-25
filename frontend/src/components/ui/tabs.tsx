"use client";

import * as TabsPrimitive from "@radix-ui/react-tabs";

import { cn } from "@/lib/cn";

export const Tabs = TabsPrimitive.Root;

export function TabsList({ className, ...props }: React.ComponentProps<typeof TabsPrimitive.List>) {
  return (
    <TabsPrimitive.List
      className={cn("flex [scrollbar-width:none] items-center gap-1 overflow-x-auto", className)}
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
        // A aba ativa é preenchida com a cor do texto: contraste máximo, sem depender de um traço.
        "inline-flex h-10 shrink-0 items-center gap-2 rounded-d pr-5 pl-3.5 text-base font-medium text-fg-muted transition-colors duration-200 [--d:20px] hover:bg-surface-hover hover:text-fg focus-visible:-outline-offset-3 disabled:pointer-events-none disabled:opacity-50 data-[state=active]:bg-fg data-[state=active]:text-bg [&_svg]:size-4",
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
