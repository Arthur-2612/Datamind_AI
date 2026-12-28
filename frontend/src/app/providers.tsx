"use client";

import { QueryClientProvider } from "@tanstack/react-query";
import { useRouter } from "next/navigation";
import { useCallback, useState } from "react";

import { FieldProvider } from "@/components/field/field";
import { Toaster } from "@/components/ui/toaster";
import { ServerNotice } from "@/features/system/server-notice";
import { useTheme } from "@/hooks/use-theme";
import { LocaleProvider, type Locale } from "@/i18n";
import { createQueryClient } from "@/lib/query-client";

export function Providers({ children, locale }: { children: React.ReactNode; locale: Locale }) {
  // One client per browser session; created lazily so it is never shared across requests.
  const [queryClient] = useState(createQueryClient);
  const { theme } = useTheme();
  const router = useRouter();
  // A API traduz os textos que ela escreve (resultados, erros) pelo cookie de
  // idioma: ao trocar, buscamos tudo de novo e o servidor redesenha os títulos.
  const refetchInNewLanguage = useCallback(() => {
    void queryClient.invalidateQueries();
    router.refresh();
  }, [queryClient, router]);
  return (
    <LocaleProvider initialLocale={locale} onChange={refetchInNewLanguage}>
      <QueryClientProvider client={queryClient}>
        <FieldProvider>
          <ServerNotice />
          {/* relative: o que se prende ao alto da página começa abaixo da faixa. */}
          <div className="relative">{children}</div>
        </FieldProvider>
        <Toaster theme={theme} />
      </QueryClientProvider>
    </LocaleProvider>
  );
}
