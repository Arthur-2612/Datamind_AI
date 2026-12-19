import {
  Bot,
  Boxes,
  ChartNoAxesColumn,
  Database,
  FileText,
  FolderKanban,
  History,
  LayoutDashboard,
  Settings,
  type LucideIcon,
} from "lucide-react";

export interface NavItem {
  label: string;
  href: string;
  icon: LucideIcon;
  /** Sections whose phase has not shipped yet are listed but not linked. */
  available: boolean;
}

export const PRIMARY_NAV: readonly NavItem[] = [
  { label: "Overview", href: "/overview", icon: LayoutDashboard, available: true },
  { label: "Projects", href: "/projects", icon: FolderKanban, available: false },
  { label: "Datasets", href: "/datasets", icon: Database, available: false },
  { label: "Analyses", href: "/analyses", icon: ChartNoAxesColumn, available: false },
  { label: "AI agents", href: "/agents", icon: Bot, available: false },
  { label: "Models", href: "/models", icon: Boxes, available: false },
  { label: "Reports", href: "/reports", icon: FileText, available: false },
  { label: "History", href: "/history", icon: History, available: false },
];

export const SECONDARY_NAV: readonly NavItem[] = [
  { label: "Settings", href: "/settings", icon: Settings, available: true },
];

export function isActive(pathname: string, href: string): boolean {
  return pathname === href || pathname.startsWith(`${href}/`);
}
