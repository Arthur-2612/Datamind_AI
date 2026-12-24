"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useLayoutEffect, useRef, useState } from "react";

import { isActive, type NavItem } from "@/components/layout/navigation";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { cn } from "@/lib/cn";
import { useI18n } from "@/i18n";

interface NavListProps {
  items: readonly NavItem[];
  collapsed?: boolean;
  onNavigate?: () => void;
}

// O ícone dá um pequeno salto (mola) ao passar o ponteiro sobre o item.
const itemBase =
  "group/nav relative z-10 flex h-11 items-center gap-3.5 rounded-lg px-3 text-md transition-colors duration-200 [&_svg]:size-5 [&_svg]:shrink-0 [&_svg]:transition-transform [&_svg]:duration-500 [&_svg]:ease-[var(--ease-spring)] hover:[&_svg]:scale-110 hover:[&_svg]:-rotate-6";

/**
 * A pílula azul do item ativo é um elemento só, que desliza até o item da
 * página atual. Medimos a posição do link com aria-current="page" depois de
 * cada navegação. Na primeira medida ela aparece direto, sem deslizar do topo.
 */
function useActiveIndicator(pathname: string, collapsed: boolean) {
  const list = useRef<HTMLUListElement>(null);
  const [box, setBox] = useState<{ top: number; height: number } | null>(null);
  const [animate, setAnimate] = useState(false);

  useLayoutEffect(() => {
    const active = list.current?.querySelector<HTMLElement>('[aria-current="page"]');
    if (!active) {
      setBox(null);
      return;
    }
    setBox({ top: active.offsetTop, height: active.offsetHeight });
    // Liga a animação só depois de a pílula já estar no lugar.
    const frame = requestAnimationFrame(() => setAnimate(true));
    return () => cancelAnimationFrame(frame);
  }, [pathname, collapsed]);

  return { list, box, animate };
}

export function NavList({ items, collapsed = false, onNavigate }: NavListProps) {
  const { t } = useI18n();
  const pathname = usePathname();
  const { list, box, animate } = useActiveIndicator(pathname, collapsed);

  return (
    <ul ref={list} className="relative grid gap-0.5">
      {box ? (
        <li
          aria-hidden
          className={cn(
            "pointer-events-none absolute inset-x-0 rounded-lg bg-primary-subtle shadow-[inset_2px_0_0_0_var(--primary)]",
            animate && "transition-[top,height] duration-500 ease-[var(--ease-spring)]",
          )}
          style={{ top: box.top, height: box.height }}
        />
      ) : null}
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
                ? // O fundo do item ativo é a pílula que desliza (acima); o ícone ganha a cor de destaque.
                  "font-medium text-fg [&_svg]:text-primary"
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
