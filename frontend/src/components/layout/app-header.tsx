import { MobileNav } from "@/components/layout/mobile-nav";
import { ThemeToggle } from "@/components/layout/theme-toggle";

/** Top bar: navigation on small screens, global controls, and the account menu. */
export function AppHeader({ accountMenu }: { accountMenu?: React.ReactNode }) {
  return (
    <header className="sticky top-0 z-40 flex h-14 items-center gap-2 border-b border-border bg-bg/90 px-3 backdrop-blur md:px-6">
      <MobileNav />
      <div className="flex-1" />
      <ThemeToggle />
      {accountMenu}
    </header>
  );
}
