"use client";

import { ArrowLeft, ArrowRight } from "lucide-react";
import Link from "next/link";

import { Logo } from "@/components/layout/logo";
import { NavList } from "@/components/layout/nav-list";
import { PRIMARY_NAV, SECONDARY_NAV } from "@/components/layout/navigation";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/cn";
import { useI18n } from "@/i18n";

interface AppSidebarProps {
  collapsed: boolean;
  onCollapsedChange: (collapsed: boolean) => void;
}

export function AppSidebar({ collapsed, onCollapsedChange }: AppSidebarProps) {
  const { t } = useI18n();
  return (
    <aside
      data-collapsed={collapsed}
      className={cn(
        "sticky top-0 hidden h-dvh shrink-0 flex-col border-r border-border bg-bg-subtle transition-[width] duration-200 ease-standard md:flex",
        collapsed ? "w-16" : "w-64",
      )}
    >
      <div className={cn("flex h-16 items-center", collapsed ? "justify-center" : "px-4")}>
        <Link href="/overview" className="rounded-md">
          <Logo collapsed={collapsed} />
        </Link>
      </div>
      <nav
        aria-label={t("Main")}
        className="flex flex-1 flex-col justify-between overflow-y-auto px-3 pt-2 pb-3"
      >
        <NavList items={PRIMARY_NAV} collapsed={collapsed} />
        <div className="grid gap-1 border-t border-border pt-3">
          <NavList items={SECONDARY_NAV} collapsed={collapsed} />
          <Button
            variant="ghost"
            size="lg"
            onClick={() => onCollapsedChange(!collapsed)}
            aria-label={collapsed ? t("Expand sidebar") : t("Collapse sidebar")}
            aria-expanded={!collapsed}
            className={cn(
              "h-11 justify-start gap-3.5 px-3 text-md [&_svg]:size-5",
              collapsed && "justify-center px-0",
            )}
          >
            {collapsed ? <ArrowRight aria-hidden /> : <ArrowLeft aria-hidden />}
            {collapsed ? null : <span className="font-normal">{t("Collapse")}</span>}
          </Button>
        </div>
      </nav>
    </aside>
  );
}
