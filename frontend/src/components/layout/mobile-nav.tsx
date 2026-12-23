"use client";

import * as DialogPrimitive from "@radix-ui/react-dialog";
import { Menu, X } from "lucide-react";
import { useState } from "react";

import { Logo } from "@/components/layout/logo";
import { NavList } from "@/components/layout/nav-list";
import { PRIMARY_NAV, SECONDARY_NAV } from "@/components/layout/navigation";
import { Button } from "@/components/ui/button";
import { useI18n } from "@/i18n";

export function MobileNav() {
  const { t } = useI18n();
  const [open, setOpen] = useState(false);
  const close = () => setOpen(false);

  return (
    <DialogPrimitive.Root open={open} onOpenChange={setOpen}>
      <DialogPrimitive.Trigger asChild>
        <Button variant="ghost" size="icon" className="md:hidden" aria-label={t("Open navigation")}>
          <Menu aria-hidden />
        </Button>
      </DialogPrimitive.Trigger>
      <DialogPrimitive.Portal>
        <DialogPrimitive.Overlay className="fixed inset-0 z-50 bg-overlay md:hidden" />
        <DialogPrimitive.Content className="fixed inset-y-0 left-0 z-50 flex w-72 max-w-[85vw] flex-col border-r border-border bg-bg-subtle focus:outline-none md:hidden">
          <div className="flex h-14 items-center justify-between px-4">
            <Logo />
            <DialogPrimitive.Close asChild>
              <Button variant="ghost" size="icon-sm" aria-label={t("Close navigation")}>
                <X aria-hidden />
              </Button>
            </DialogPrimitive.Close>
          </div>
          <DialogPrimitive.Title className="sr-only">{t("Navigation")}</DialogPrimitive.Title>
          <DialogPrimitive.Description className="sr-only">
            {t("Move between sections of DataMind AI.")}
          </DialogPrimitive.Description>
          <nav
            aria-label={t("Main")}
            className="flex flex-1 flex-col justify-between overflow-y-auto px-2 pb-3"
          >
            <NavList items={PRIMARY_NAV} onNavigate={close} />
            <div className="border-t border-border pt-2">
              <NavList items={SECONDARY_NAV} onNavigate={close} />
            </div>
          </nav>
        </DialogPrimitive.Content>
      </DialogPrimitive.Portal>
    </DialogPrimitive.Root>
  );
}
