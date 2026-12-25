import { tmpdir } from "node:os";
import { join } from "node:path";

import { defineConfig, devices } from "@playwright/test";

/**
 * End-to-end tests run the real stack: FastAPI (with PostgreSQL and Redis)
 * behind the Next.js production server. Start PostgreSQL and Redis first;
 * the backend server migrates its own database before starting.
 */
const E2E_DATABASE_URL =
  process.env.E2E_DATABASE_URL ??
  "postgresql+asyncpg://datamind:datamind@localhost:5432/datamind_e2e";
const E2E_REDIS_URL = process.env.E2E_REDIS_URL ?? "redis://localhost:6379/14";
// Arquivos enviados nos testes ficam numa pasta temporária, fora do projeto.
const E2E_STORAGE_ROOT = join(tmpdir(), "datamind-e2e-storage");

export default defineConfig({
  testDir: "./e2e",
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? [["github"], ["html", { open: "never" }]] : "list",
  use: {
    baseURL: "http://localhost:3000",
    trace: "off",
    // Como quem pede menos movimento: a abertura não espera e o fundo aparece
    // pronto. Assim nenhum teste depende de animação; a abertura animada tem o
    // teste próprio em e2e/opening.spec.ts.
    contextOptions: { reducedMotion: "reduce" },
    // Optional: reuse a system Chromium instead of the one `playwright install` downloads.
    ...(process.env.PLAYWRIGHT_CHROMIUM_PATH
      ? { launchOptions: { executablePath: process.env.PLAYWRIGHT_CHROMIUM_PATH } }
      : {}),
  },
  projects: [{ name: "chromium", use: { ...devices["Desktop Chrome"] } }],
  webServer: [
    {
      command:
        "uv run alembic upgrade head && uv run uvicorn app.main:create_app --factory --port 8000",
      cwd: "../backend",
      url: "http://localhost:8000/health/live",
      reuseExistingServer: !process.env.CI,
      timeout: 120_000,
      env: {
        ENVIRONMENT: "development",
        DATABASE_URL: E2E_DATABASE_URL,
        REDIS_URL: E2E_REDIS_URL,
        STORAGE_ROOT: E2E_STORAGE_ROOT,
        // Every test registers and signs in; the production limit would throttle the suite.
        RATE_LIMIT_AUTH_PER_MINUTE: "1000",
        LOG_LEVEL: "WARNING",
        // Sem modelo de linguagem: o teste não depende de rede nem de chave de API.
        LLM_DEFAULT_MODEL: "",
      },
    },
    {
      // Same server the Docker image runs. Rewrites to the API are resolved at build
      // time, so build with API_INTERNAL_URL pointing at this backend (default works).
      command: "pnpm start:standalone",
      url: "http://localhost:3000/login",
      reuseExistingServer: !process.env.CI,
      timeout: 120_000,
      env: { PORT: "3000", HOSTNAME: "127.0.0.1" },
    },
  ],
});
