import { LanguageSwitcher } from "@/components/layout/language-switcher";
import { MobileNav } from "@/components/layout/mobile-nav";
import { ThemeToggle } from "@/components/layout/theme-toggle";

/** Top bar: navigation on small screens, global controls, and the account menu. */
export function AppHeader({ accountMenu }: { accountMenu?: React.ReactNode }) {
  return (
    <header className="sticky top-0 z-40 flex h-16 items-center gap-2 border-b border-border bg-bg/85 px-3 backdrop-blur md:px-8">
      <MobileNav />
      <div className="flex-1" />
      <LanguageSwitcher />
      <ThemeToggle />
      {accountMenu}
    </header>
  );
}
