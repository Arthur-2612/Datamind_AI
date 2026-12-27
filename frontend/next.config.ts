import type { NextConfig } from "next";

import { apiAddress } from "./src/lib/api-address";

// Internal address of the FastAPI service. The browser always calls the API on
// the same origin (/api/...), so auth cookies work without permissive CORS
// (ADR-0008). The value is read at build time for standalone output.
const apiInternalUrl = apiAddress(process.env);

// Content-Security-Policy: o navegador só carrega scripts, estilos, imagens e
// conexões da própria origem. Nada de iframes, plugins ou formulários para
// outros sites. Limitação conhecida: o Next.js escreve scripts inline (dados
// das páginas), então 'unsafe-inline' continua necessário para scripts; a
// proteção principal contra XSS é o React escapar todo texto. Em
// desenvolvimento o recarregamento rápido do Next precisa de 'unsafe-eval'.
const isDev = process.env.NODE_ENV !== "production";
const contentSecurityPolicy = [
  "default-src 'self'",
  `script-src 'self' 'unsafe-inline'${isDev ? " 'unsafe-eval'" : ""}`,
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data: blob:",
  "font-src 'self' data:",
  "connect-src 'self'",
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self'",
  "frame-ancestors 'none'",
].join("; ");

const securityHeaders = [
  { key: "Content-Security-Policy", value: contentSecurityPolicy },
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "X-Frame-Options", value: "DENY" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=()" },
];

const nextConfig: NextConfig = {
  // Pacote pronto para o Docker. A Vercel monta o dela.
  output: process.env.VERCEL ? undefined : "standalone",
  poweredByHeader: false,
  reactStrictMode: true,
  cacheComponents: true,
  partialPrefetching: true,
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
  async rewrites() {
    return [
      { source: "/api/:path*", destination: `${apiInternalUrl}/api/:path*` },
      { source: "/health/:path*", destination: `${apiInternalUrl}/health/:path*` },
    ];
  },
  // O antigo "Histórico" virou a tela de análises; links salvos continuam valendo.
  async redirects() {
    return [{ source: "/history", destination: "/analyses", permanent: true }];
  },
  async headers() {
    return [{ source: "/:path*", headers: securityHeaders }];
  },
};

export default nextConfig;
