"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

import { LanguageSwitcher } from "@/components/layout/language-switcher";
import { Logo } from "@/components/layout/logo";
import { isActive } from "@/components/layout/navigation";
import { ThemeToggle } from "@/components/layout/theme-toggle";
import { cn } from "@/lib/cn";

/** Marca, idioma, tema e conta. As seções ficam no menu de baixo. */
export function AppHeader({ accountMenu }: { accountMenu?: React.ReactNode }) {
  // As faixas coloridas dos agentes vão até o alto da janela, por trás do
  // cabeçalho; lá ele rola junto com a página em vez de ficar preso.
  const overBands = isActive(usePathname(), "/agents");
  return (
    <header
      className={cn(
        "top-0 z-40 flex h-16 items-center gap-2 px-4 md:h-20 md:gap-3 md:px-12",
        overBands
          ? "absolute inset-x-0 text-(--ink-light)"
          : "sticky bg-linear-to-b from-bg from-65% to-transparent",
      )}
    >
      <Link href="/overview" className="mr-auto rounded-md">
        <Logo />
      </Link>
      <LanguageSwitcher />
      <ThemeToggle />
      {accountMenu}
    </header>
  );
}
