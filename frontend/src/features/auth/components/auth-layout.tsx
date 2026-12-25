"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

import { FieldSlot } from "@/components/field/field";
import { entranceShape } from "@/components/field/logo-shape";
import { LanguageSwitcher } from "@/components/layout/language-switcher";
import { Logo } from "@/components/layout/logo";
import { ThemeToggle } from "@/components/layout/theme-toggle";
import { TooltipProvider } from "@/components/ui/tooltip";
import { useI18n } from "@/i18n";

/**
 * As telas de entrada: o "D" do logo, feito de quadradinhos, com o formulário
 * dentro. Abaixo de 1200px não cabe um dentro do outro: o "D" fica menor, em cima.
 */
export function AuthLayout({ children }: { children: React.ReactNode }) {
  const { t } = useI18n();
  // O cadastro tem um campo a mais; o "D" cresce para ele caber.
  const tall = usePathname() === "/register";
  return (
    <TooltipProvider delayDuration={300}>
      <div className="flex min-h-dvh flex-col">
        {/* Na tela larga o conteúdo sobe para trás do cabeçalho; o z-10 mantém os botões clicáveis. */}
        <header className="relative z-10 flex h-16 items-center gap-2 px-4 md:h-20 md:gap-3 md:px-12">
          <Link href="/login" className="mr-auto rounded-md">
            <Logo />
          </Link>
          <LanguageSwitcher />
          <ThemeToggle />
        </header>
        <div className="grid flex-1 content-start gap-6 px-5 pb-12 min-[1200px]:-mt-20 min-[1200px]:grid-cols-[minmax(0,1fr)_auto] min-[1200px]:items-center min-[1200px]:gap-0 min-[1200px]:py-4 md:px-12">
          <div className="order-2 grid max-w-xl gap-5 self-start max-[1200px]:mx-auto max-[1200px]:max-w-md max-[1200px]:border-t-2 max-[1200px]:border-border max-[1200px]:pt-8 min-[1200px]:order-none min-[1200px]:pt-24">
            <p className="type-display text-xl text-balance text-fg min-[1200px]:text-2xl min-[1400px]:text-3xl">
              {t("Ask your data a question. Get answers you can check.")}
            </p>
            <p className="max-w-md text-md text-fg-muted">
              {t(
                "A team of agents plans each analysis, and Python tools compute every statistic, model metric and chart from your data. Each result shows which tool produced it.",
              )}
            </p>
          </div>
          {/* Na tela larga, o "D" e o formulário dividem a mesma célula da grade. */}
          <main
            style={
              {
                "--d-side": tall ? "min(68vw, max(108dvh, 940px))" : "min(66vw, max(92dvh, 800px))",
              } as React.CSSProperties
            }
            className="grid justify-items-center gap-6 min-[1200px]:justify-items-start"
          >
            {/* O lugar do "D" cobre o formulário: sem pointer-events-none, ele ficaria com os cliques. */}
            <FieldSlot
              shape={entranceShape}
              className="pointer-events-none [grid-column:1] size-52 min-[1200px]:[grid-row:1] min-[1200px]:size-(--d-side)"
            />
            <div className="[grid-column:1] w-full max-w-md min-[1200px]:[grid-row:1] min-[1200px]:ml-[40.8%] min-[1200px]:w-[40.5%] min-[1200px]:max-w-none min-[1200px]:self-center">
              {children}
            </div>
          </main>
        </div>
      </div>
    </TooltipProvider>
  );
}

export function AuthHeading({
  title,
  description,
}: {
  title: string;
  description?: React.ReactNode;
}) {
  return (
    <div className="mb-6 grid gap-2 min-[1200px]:max-w-[80%]">
      <h1 className="type-display text-xl text-balance text-fg min-[1200px]:text-lg min-[1400px]:text-xl">
        {title}
      </h1>
      {description ? <p className="text-md text-balance text-fg-muted">{description}</p> : null}
    </div>
  );
}

export function FormAlert({
  message,
  children,
}: {
  message?: string | undefined;
  children?: React.ReactNode;
}) {
  if (!message) return null;
  return (
    <div
      role="alert"
      className="rounded-lg bg-danger-subtle py-3 pr-4 pl-4 text-base text-fg shadow-[inset_4px_0_0_0_var(--danger)]"
    >
      {message}
      {children}
    </div>
  );
}
