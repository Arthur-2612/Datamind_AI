"use client";

import { QueryClientProvider } from "@tanstack/react-query";
import { useRouter } from "next/navigation";
import { useCallback, useState } from "react";

import { SpotlightTracker } from "@/components/layout/spotlight-tracker";
import { Toaster } from "@/components/ui/toaster";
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
        {children}
        <Toaster theme={theme} />
        <SpotlightTracker />
      </QueryClientProvider>
    </LocaleProvider>
  );
}
