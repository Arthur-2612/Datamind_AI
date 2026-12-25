import type { MessageKey } from "@/i18n";

export interface NavItem {
  label: MessageKey;
  href: string;
}

/** As seções do menu. Configurações fica no menu da conta (account-menu.tsx). */
export const PRIMARY_NAV: readonly NavItem[] = [
  { label: "Overview", href: "/overview" },
  { label: "Projects", href: "/projects" },
  { label: "Datasets", href: "/datasets" },
  { label: "Analyses", href: "/analyses" },
  { label: "AI agents", href: "/agents" },
  { label: "Models", href: "/models" },
  { label: "Reports", href: "/reports" },
];

export function isActive(pathname: string, href: string): boolean {
  return pathname === href || pathname.startsWith(`${href}/`);
}
