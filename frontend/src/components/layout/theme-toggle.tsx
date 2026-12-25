"use client";

import { Moon, Sun } from "lucide-react";
import { flushSync } from "react-dom";

import { Button } from "@/components/ui/button";
import { useTheme } from "@/hooks/use-theme";
import { useI18n } from "@/i18n";

/**
 * Troca o tema com a View Transitions API: o navegador tira uma "foto" da tela
 * antiga, aplica o tema novo e nós revelamos a tela nova num círculo que cresce
 * a partir do botão. Sem suporte no navegador, ou com "reduzir movimento", a
 * troca é direta, como antes.
 */
export function ThemeToggle() {
  const { t } = useI18n();
  const { theme, setTheme } = useTheme();
  const next = theme === "dark" ? "light" : "dark";

  function toggle(event: React.MouseEvent<HTMLButtonElement>) {
    // flushSync: o React atualiza o ícone já dentro da foto da tela nova.
    const apply = () => flushSync(() => setTheme(next));
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (!document.startViewTransition || reduced) {
      apply();
      return;
    }
    const box = event.currentTarget.getBoundingClientRect();
    const x = box.left + box.width / 2;
    const y = box.top + box.height / 2;
    // O raio que cobre a tela inteira a partir do botão.
    const radius = Math.hypot(Math.max(x, innerWidth - x), Math.max(y, innerHeight - y));
    const transition = document.startViewTransition(apply);
    void transition.ready.then(() => {
      document.documentElement.animate(
        { clipPath: [`circle(0px at ${x}px ${y}px)`, `circle(${radius}px at ${x}px ${y}px)`] },
        {
          duration: 550,
          easing: "cubic-bezier(0.16, 1, 0.3, 1)",
          pseudoElement: "::view-transition-new(root)",
        },
      );
    });
  }

  return (
    <Button
      variant="ghost"
      size="icon"
      onClick={toggle}
      aria-label={next === "dark" ? t("Switch to dark theme") : t("Switch to light theme")}
      className="bg-surface text-fg [&_svg]:transition-transform [&_svg]:duration-500 [&_svg]:ease-[var(--ease-spring)] hover:[&_svg]:rotate-45"
    >
      {theme === "dark" ? <Sun aria-hidden /> : <Moon aria-hidden />}
    </Button>
  );
}
