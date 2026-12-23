import type { Metadata, Viewport } from "next";
import { GeistMono } from "geist/font/mono";
import { GeistSans } from "geist/font/sans";
// Fonte servida pelo próprio site (a política de segurança bloqueia fontes de fora).
import "@fontsource-variable/bricolage-grotesque/opsz.css";

import { Providers } from "@/app/providers";
import { htmlLang } from "@/i18n/locale";
import { getLocale } from "@/i18n/server";
import { THEME_BOOT_SCRIPT } from "@/lib/theme";
import "@/styles/globals.css";

export const metadata: Metadata = {
  title: { default: "DataMind AI", template: "%s | DataMind AI" },
  description: "Analyze datasets with a team of specialized AI agents running real computations.",
};

// O layout lê o cookie de idioma em cada requisição, para a página já chegar
// no idioma certo (sem trocar o texto depois de carregar). Isso impede guardar
// uma versão pronta da página; para um app com login, isso não pesa.
export const instant = false;

export const viewport: Viewport = {
  colorScheme: "dark light",
};

export default async function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  // O servidor já desenha no idioma certo; assim não há troca de texto ao carregar.
  const locale = await getLocale();
  return (
    // The boot script may switch data-theme before hydration; that difference is expected.
    <html
      lang={htmlLang(locale)}
      data-theme="dark"
      suppressHydrationWarning
      className={`${GeistSans.variable} ${GeistMono.variable}`}
    >
      <head>
        <script dangerouslySetInnerHTML={{ __html: THEME_BOOT_SCRIPT }} />
      </head>
      <body>
        <Providers locale={locale}>{children}</Providers>
      </body>
    </html>
  );
}
