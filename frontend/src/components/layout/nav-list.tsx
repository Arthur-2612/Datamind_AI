"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

import { isActive, type NavItem } from "@/components/layout/navigation";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { cn } from "@/lib/cn";
import { useI18n } from "@/i18n";

interface NavListProps {
  items: readonly NavItem[];
  collapsed?: boolean;
  onNavigate?: () => void;
}

const itemBase =
  "relative flex h-11 items-center gap-3.5 rounded-lg px-3 text-md transition-colors duration-150 [&_svg]:size-5 [&_svg]:shrink-0";

export function NavList({ items, collapsed = false, onNavigate }: NavListProps) {
  const { t } = useI18n();
  const pathname = usePathname();

  return (
    <ul className="grid gap-0.5">
      {items.map((item) => {
        const Icon = item.icon;
        const active = item.available && isActive(pathname, item.href);
        const content = (
          <>
            <Icon aria-hidden />
            <span className={cn("truncate", collapsed && "sr-only")}>{t(item.label)}</span>
          </>
        );

        const element = item.available ? (
          <Link
            href={item.href}
            onClick={onNavigate}
            aria-current={active ? "page" : undefined}
            className={cn(
              itemBase,
              active
                ? // O item ativo vira uma pílula azul preenchida; o ícone ganha a cor de destaque.
                  "bg-primary-subtle font-medium text-fg [&_svg]:text-primary"
                : "text-fg-muted hover:bg-surface-hover hover:text-fg",
            )}
          >
            {content}
          </Link>
        ) : (
          <span
            role="link"
            aria-disabled="true"
            className={cn(itemBase, "cursor-not-allowed text-fg-muted opacity-45")}
          >
            {content}
            <span className="sr-only">{t(", not available yet")}</span>
          </span>
        );

        const tooltip = collapsed
          ? t(item.label) + (item.available ? "" : ` (${t("not available yet")})`)
          : item.available
            ? null
            : t("Not available yet");

        return (
          <li key={item.href}>
            {tooltip ? (
              <Tooltip>
                <TooltipTrigger asChild>{element}</TooltipTrigger>
                <TooltipContent side="right">{tooltip}</TooltipContent>
              </Tooltip>
            ) : (
              element
            )}
          </li>
        );
      })}
    </ul>
  );
}
