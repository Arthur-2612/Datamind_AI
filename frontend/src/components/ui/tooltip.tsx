"use client";

import * as TooltipPrimitive from "@radix-ui/react-tooltip";

import { cn } from "@/lib/cn";

export const TooltipProvider = TooltipPrimitive.Provider;
export const Tooltip = TooltipPrimitive.Root;
export const TooltipTrigger = TooltipPrimitive.Trigger;

export function TooltipContent({
  className,
  sideOffset = 6,
  ...props
}: React.ComponentProps<typeof TooltipPrimitive.Content>) {
  return (
    <TooltipPrimitive.Portal>
      <TooltipPrimitive.Content
        sideOffset={sideOffset}
        className={cn(
          "z-50 origin-(--radix-tooltip-content-transform-origin) rounded-d bg-surface-raised py-1.5 pr-3 pl-2.5 text-sm text-fg shadow-popover [--d:16px] data-[state=delayed-open]:animate-[pop-in_200ms_var(--ease-out-expo)]",
          className,
        )}
        {...props}
      />
    </TooltipPrimitive.Portal>
  );
}
