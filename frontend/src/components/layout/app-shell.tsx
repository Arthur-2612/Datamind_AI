"use client";

import { AppHeader } from "@/components/layout/app-header";
import { BottomNav } from "@/components/layout/bottom-nav";
import { TooltipProvider } from "@/components/ui/tooltip";
import { useI18n } from "@/i18n";

export function AppShell({
  accountMenu,
  children,
}: {
  accountMenu?: React.ReactNode;
  children: React.ReactNode;
}) {
  const { t } = useI18n();
  return (
    <TooltipProvider delayDuration={300}>
      <a
        href="#main"
        className="sr-only z-50 rounded-d bg-primary py-2 pr-5 pl-3 font-semibold text-primary-fg focus:not-sr-only focus:fixed focus:top-3 focus:left-3"
      >
        {t("Skip to content")}
      </a>
      <AppHeader accountMenu={accountMenu} />
      {/* O espaço embaixo garante que o fim da página nunca fique atrás do menu. */}
      <main
        id="main"
        tabIndex={-1}
        className="px-4 pt-4 pb-44 focus:outline-none md:px-12 md:pt-6 md:pb-48"
      >
        <div className="mx-auto w-full max-w-[1320px]">{children}</div>
      </main>
      <BottomNav />
    </TooltipProvider>
  );
}
