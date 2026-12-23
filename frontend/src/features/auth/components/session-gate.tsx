"use client";

import { usePathname, useRouter } from "next/navigation";
import { useEffect } from "react";

import { AppShell } from "@/components/layout/app-shell";
import { ErrorState } from "@/components/states/error-state";
import { LogoMark } from "@/components/layout/logo";
import { isUnauthenticated, useCurrentUser } from "@/features/auth/api";
import { AccountMenu } from "@/features/auth/components/account-menu";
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

  useEffect(() => {
    if (signedOut) {
      const next = encodeURIComponent(pathname);
      router.replace(`/login?next=${next}&reason=session_expired`);
    }
  }, [signedOut, pathname, router]);

  if (me.isSuccess) {
    return <AppShell accountMenu={<AccountMenu user={me.data} />}>{children}</AppShell>;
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

/** Tela de carregamento enquanto a conta do usuário é buscada. */
export function WorkspaceLoading() {
  const { t } = useI18n();
  return (
    <div
      role="status"
      aria-label={t("Loading your workspace")}
      className="flex min-h-dvh items-center justify-center"
    >
      <LogoMark className="size-6 animate-pulse" />
    </div>
  );
}
