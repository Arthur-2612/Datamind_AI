"use client";

import { QueryClientProvider } from "@tanstack/react-query";
import { useState } from "react";

import { Toaster } from "@/components/ui/toaster";
import { useTheme } from "@/hooks/use-theme";
import { LocaleProvider, type Locale } from "@/i18n";
import { createQueryClient } from "@/lib/query-client";

export function Providers({ children, locale }: { children: React.ReactNode; locale: Locale }) {
  // One client per browser session; created lazily so it is never shared across requests.
  const [queryClient] = useState(createQueryClient);
  const { theme } = useTheme();
  return (
    <LocaleProvider initialLocale={locale}>
      <QueryClientProvider client={queryClient}>
        {children}
        <Toaster theme={theme} />
      </QueryClientProvider>
    </LocaleProvider>
  );
}
