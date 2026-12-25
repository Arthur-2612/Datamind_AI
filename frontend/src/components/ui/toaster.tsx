"use client";

import { Toaster as Sonner } from "sonner";

export { toast } from "sonner";

export function Toaster({ theme = "dark" }: { theme?: "dark" | "light" }) {
  return (
    <Sonner
      theme={theme}
      // Em cima: embaixo fica o menu, que o aviso cobriria.
      position="top-right"
      offset={{ top: 84 }}
      mobileOffset={{ top: 76 }}
      closeButton
      toastOptions={{
        classNames: {
          toast: "!rounded-lg !border-0 !bg-surface-raised !text-fg !shadow-popover !text-base",
          description: "!text-fg-muted",
          success: "[&_[data-icon]]:!text-success",
          error: "[&_[data-icon]]:!text-danger",
          warning: "[&_[data-icon]]:!text-warning",
        },
      }}
    />
  );
}
