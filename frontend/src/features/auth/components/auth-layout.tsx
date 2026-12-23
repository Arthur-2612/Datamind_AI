"use client";

import Link from "next/link";

import { LanguageSwitcher } from "@/components/layout/language-switcher";
import { Logo } from "@/components/layout/logo";
import { PipelineSchematic } from "@/features/auth/components/pipeline-schematic";
import { useI18n } from "@/i18n";

export function AuthLayout({ children }: { children: React.ReactNode }) {
  const { t } = useI18n();
  return (
    <div className="grid min-h-dvh lg:grid-cols-[minmax(0,1fr)_minmax(0,1.25fr)]">
      <div className="flex flex-col px-6 py-6 sm:px-10">
        <div className="flex items-center justify-between gap-4">
          <Link href="/login" className="rounded-md">
            <Logo />
          </Link>
          <LanguageSwitcher />
        </div>
        <main className="flex flex-1 items-center py-10">
          <div className="mx-auto w-full max-w-sm">{children}</div>
        </main>
      </div>
      {/* O painel da direita é a vitrine: o que o produto faz, em uma frase e um desenho. */}
      <aside className="relative hidden overflow-hidden border-l border-border bg-bg-subtle lg:flex">
        {/* O milimetrado some aos poucos em direção às bordas, para não competir com o texto. */}
        <div
          aria-hidden
          className="absolute inset-0 graph-paper [mask-image:radial-gradient(ellipse_80%_70%_at_60%_55%,black,transparent)]"
        />
        <div className="relative mx-auto flex w-full max-w-xl flex-col justify-center gap-10 px-12 py-12 xl:px-14">
          <div className="grid gap-5">
            <p className="type-display text-3xl font-semibold text-balance text-fg">
              {t("Ask your data a question. Get answers you can check.")}
            </p>
            <p className="max-w-md text-md text-fg-muted">
              {t(
                "A team of agents plans each analysis, and Python tools compute every statistic, model metric and chart from your data. Each result shows which tool produced it.",
              )}
            </p>
          </div>
          <PipelineSchematic />
        </div>
      </aside>
    </div>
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
    <div className="mb-8 grid gap-2">
      <h1 className="type-display text-2xl font-semibold text-fg">{title}</h1>
      {description ? <p className="text-md text-fg-muted">{description}</p> : null}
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
      className="rounded-md border border-danger/40 bg-danger-subtle px-3 py-2.5 text-base text-fg"
    >
      {message}
      {children}
    </div>
  );
}
