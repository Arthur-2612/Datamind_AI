"use client";

import { PanelLeftClose, PanelLeftOpen } from "lucide-react";
import Link from "next/link";

import { Logo } from "@/components/layout/logo";
import { NavList } from "@/components/layout/nav-list";
import { PRIMARY_NAV, SECONDARY_NAV } from "@/components/layout/navigation";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/cn";

interface AppSidebarProps {
  collapsed: boolean;
  onCollapsedChange: (collapsed: boolean) => void;
}

export function AppSidebar({ collapsed, onCollapsedChange }: AppSidebarProps) {
  return (
    <aside
      data-collapsed={collapsed}
      className={cn(
        "sticky top-0 hidden h-dvh shrink-0 flex-col border-r border-border bg-bg-subtle transition-[width] duration-200 ease-standard md:flex",
        collapsed ? "w-14" : "w-60",
      )}
    >
      <div className={cn("flex h-14 items-center", collapsed ? "justify-center" : "px-4")}>
        <Link href="/overview" className="rounded-md">
          <Logo collapsed={collapsed} />
        </Link>
      </div>
      <nav
        aria-label="Main"
        className="flex flex-1 flex-col justify-between overflow-y-auto px-2 pb-2"
      >
        <NavList items={PRIMARY_NAV} collapsed={collapsed} />
        <div className="grid gap-1 border-t border-border pt-2">
          <NavList items={SECONDARY_NAV} collapsed={collapsed} />
          <Button
            variant="ghost"
            size="sm"
            onClick={() => onCollapsedChange(!collapsed)}
            aria-label={collapsed ? "Expand sidebar" : "Collapse sidebar"}
            aria-expanded={!collapsed}
            className={cn("justify-start gap-3 px-2.5", collapsed && "justify-center px-0")}
          >
            {collapsed ? <PanelLeftOpen aria-hidden /> : <PanelLeftClose aria-hidden />}
            {collapsed ? null : <span className="font-normal">Collapse</span>}
          </Button>
        </div>
      </nav>
    </aside>
  );
}
