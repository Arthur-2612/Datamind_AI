import {
  Bot,
  Box,
  ChartColumn,
  Database,
  FileText,
  Folder,
  History,
  LayoutGrid,
  Settings,
  type LucideIcon,
} from "lucide-react";

import type { MessageKey } from "@/i18n";

export interface NavItem {
  label: MessageKey;
  href: string;
  icon: LucideIcon;
  /** Sections whose phase has not shipped yet are listed but not linked. */
  available: boolean;
}

export const PRIMARY_NAV: readonly NavItem[] = [
  { label: "Overview", href: "/overview", icon: LayoutGrid, available: true },
  { label: "Projects", href: "/projects", icon: Folder, available: true },
  { label: "Datasets", href: "/datasets", icon: Database, available: true },
  { label: "Analyses", href: "/analyses", icon: ChartColumn, available: true },
  { label: "AI agents", href: "/agents", icon: Bot, available: true },
  { label: "Models", href: "/models", icon: Box, available: true },
  { label: "Reports", href: "/reports", icon: FileText, available: true },
  { label: "History", href: "/history", icon: History, available: true },
];

export const SECONDARY_NAV: readonly NavItem[] = [
  { label: "Settings", href: "/settings", icon: Settings, available: true },
];

export function isActive(pathname: string, href: string): boolean {
  return pathname === href || pathname.startsWith(`${href}/`);
}
