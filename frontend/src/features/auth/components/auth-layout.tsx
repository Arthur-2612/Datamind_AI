import Link from "next/link";

import { Logo } from "@/components/layout/logo";
import { PipelineSchematic } from "@/features/auth/components/pipeline-schematic";

export function AuthLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="grid min-h-dvh lg:grid-cols-[minmax(0,1fr)_minmax(0,1.1fr)]">
      <div className="flex flex-col px-6 py-6 sm:px-10">
        <Link href="/login" className="self-start rounded-md">
          <Logo />
        </Link>
        <main className="flex flex-1 items-center py-10">
          <div className="mx-auto w-full max-w-sm">{children}</div>
        </main>
      </div>
      <aside className="hidden items-center justify-center border-l border-border bg-bg-subtle px-10 py-12 lg:flex">
        <PipelineSchematic />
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
      <h1 className="text-xl font-semibold tracking-tight text-fg">{title}</h1>
      {description ? <p className="text-base text-fg-muted">{description}</p> : null}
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
