"use client";

import { usePathname, useRouter } from "next/navigation";
import { useEffect } from "react";

import { AppShell } from "@/components/layout/app-shell";
import { ErrorState } from "@/components/states/error-state";
import { isUnauthenticated, useCurrentUser } from "@/features/auth/api";
import { AccountMenu } from "@/features/auth/components/account-menu";
import { useIntro, WorkspaceLoading } from "@/features/auth/components/workspace-loading";
import { useI18n } from "@/i18n";

/**
 * Renders the app only for a signed-in user. proxy.ts already redirects
 * visitors without session cookies; this handles sessions that were revoked
 * or expired server-side.
 */
export function SessionGate({ children }: { children: React.ReactNode }) {
  const { t } = useI18n();
  const router = useRouter();
  const pathname = usePathname();
  const me = useCurrentUser();
  const signedOut = me.isError && isUnauthenticated(me.error);
  const intro = useIntro();

  useEffect(() => {
    if (signedOut) {
      const next = encodeURIComponent(pathname);
      router.replace(`/login?next=${next}&reason=session_expired`);
    }
  }, [signedOut, pathname, router]);

  if (me.isSuccess) {
    return (
      <>
        {/*
         * Durante a abertura a página já está montada, invisível: ela busca os
         * dados enquanto a animação roda, então a espera não atrasa a chegada deles.
         */}
        <div
          style={intro ? { visibility: "hidden" } : undefined}
          className={intro ? undefined : "animate-[fade-in_500ms_var(--ease-standard)]"}
        >
          <AppShell accountMenu={<AccountMenu user={me.data} />}>{children}</AppShell>
        </div>
        {intro ? <WorkspaceLoading /> : null}
      </>
    );
  }

  if (me.isError && !signedOut) {
    return (
      <div className="mx-auto flex min-h-dvh max-w-md items-center px-6">
        <ErrorState
          className="w-full"
          title={t("DataMind could not load your account")}
          error={me.error}
          onRetry={() => me.refetch()}
          retrying={me.isFetching}
        />
      </div>
    );
  }

  return <WorkspaceLoading />;
}
