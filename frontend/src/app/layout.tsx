import type { Metadata, Viewport } from "next";
import { GeistMono } from "geist/font/mono";
import { GeistSans } from "geist/font/sans";
// Fonte servida pelo próprio site (a política de segurança bloqueia fontes de fora).
import "@fontsource-variable/bricolage-grotesque/opsz.css";

import { Providers } from "@/app/providers";
import { THEME_BOOT_SCRIPT } from "@/lib/theme";
import "@/styles/globals.css";

export const metadata: Metadata = {
  title: { default: "DataMind AI", template: "%s · DataMind AI" },
  description: "Analyze datasets with a team of specialized AI agents running real computations.",
};

export const viewport: Viewport = {
  colorScheme: "dark light",
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    // The boot script may switch data-theme before hydration; that difference is expected.
    <html
      lang="en"
      data-theme="dark"
      suppressHydrationWarning
      className={`${GeistSans.variable} ${GeistMono.variable}`}
    >
      <head>
        <script dangerouslySetInnerHTML={{ __html: THEME_BOOT_SCRIPT }} />
      </head>
      <body>
        <Providers>{children}</Providers>
      </body>
    </html>
  );
}
