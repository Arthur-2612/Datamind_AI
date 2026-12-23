"use client";

import { AppHeader } from "@/components/layout/app-header";
import { AppSidebar } from "@/components/layout/app-sidebar";
import { TooltipProvider } from "@/components/ui/tooltip";
import { usePersistedBoolean } from "@/hooks/use-persisted-boolean";
import { useI18n } from "@/i18n";

export function AppShell({
  accountMenu,
  children,
}: {
  accountMenu?: React.ReactNode;
  children: React.ReactNode;
}) {
  const { t } = useI18n();
  const [collapsed, setCollapsed] = usePersistedBoolean("dm-sidebar-collapsed", false);

  return (
    <TooltipProvider delayDuration={300}>
      <a
        href="#main"
        className="sr-only z-50 rounded-md bg-primary px-3 py-2 text-primary-fg focus:not-sr-only focus:fixed focus:top-2 focus:left-2"
      >
        {t("Skip to content")}
      </a>
      <div className="flex min-h-dvh">
        <AppSidebar collapsed={collapsed} onCollapsedChange={setCollapsed} />
        <div className="flex min-w-0 flex-1 flex-col">
          <AppHeader accountMenu={accountMenu} />
          <main
            id="main"
            tabIndex={-1}
            className="flex-1 px-4 py-8 focus:outline-none md:px-10 md:py-10"
          >
            <div className="mx-auto w-full max-w-6xl">{children}</div>
          </main>
        </div>
      </div>
    </TooltipProvider>
  );
}
