"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

import { isActive, type NavItem } from "@/components/layout/navigation";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { cn } from "@/lib/cn";

interface NavListProps {
  items: readonly NavItem[];
  collapsed?: boolean;
  onNavigate?: () => void;
}

const itemBase =
  "relative flex h-9 items-center gap-3 rounded-md px-2.5 text-base transition-colors duration-150 [&_svg]:size-4 [&_svg]:shrink-0";

export function NavList({ items, collapsed = false, onNavigate }: NavListProps) {
  const pathname = usePathname();

  return (
    <ul className="grid gap-0.5">
      {items.map((item) => {
        const Icon = item.icon;
        const active = item.available && isActive(pathname, item.href);
        const content = (
          <>
            <Icon aria-hidden />
            <span className={cn("truncate", collapsed && "sr-only")}>{item.label}</span>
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
                ? // A marca âmbar à esquerda mostra onde você está, além da cor do ícone.
                  "bg-surface-raised font-medium text-fg before:absolute before:inset-y-2 before:-left-2 before:w-0.5 before:rounded-full before:bg-primary [&_svg]:text-primary"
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
            <span className="sr-only">, not available yet</span>
          </span>
        );

        const tooltip = collapsed
          ? item.label + (item.available ? "" : " (not available yet)")
          : item.available
            ? null
            : "Not available yet";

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
