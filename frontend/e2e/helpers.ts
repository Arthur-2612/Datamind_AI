import AxeBuilder from "@axe-core/playwright";
import { expect, type Page } from "@playwright/test";

export const PASSWORD = "a long and unusual passphrase";

export function uniqueEmail(prefix = "user"): string {
  return `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 8)}@example.com`;
}

export async function registerViaUi(page: Page, name: string, email: string) {
  await page.goto("/register");
  await page.getByLabel("Name").fill(name);
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Password", { exact: true }).fill(PASSWORD);
  await page.getByRole("button", { name: "Create account" }).click();
  await expect(page).toHaveURL(/\/overview$/);
}

export async function signOut(page: Page) {
  await page.getByRole("button", { name: /Account menu/ }).click();
  await page.getByRole("menuitem", { name: "Sign out" }).click();
  await expect(page).toHaveURL(/\/login$/);
}

/**
 * Violações de acessibilidade da página (axe).
 *
 * Um aviso (toast) que está saindo da tela fica semitransparente durante a
 * animação; se o axe medir nesse instante, acusa contraste baixo de um texto
 * que já está indo embora. Por isso ele fica de fora da verificação.
 */
export async function accessibilityViolations(page: Page) {
  // O mesmo vale para um aviso que está entrando: esperamos as animações e
  // transições em andamento terminarem antes de medir o contraste. As que se
  // repetem para sempre (indicador de carregamento) ficam de fora da espera.
  await page.waitForFunction(() =>
    document
      .getAnimations()
      .every(
        (animation) =>
          animation.playState !== "running" ||
          animation.effect?.getTiming().iterations === Infinity,
      ),
  );
  const results = await new AxeBuilder({ page })
    .exclude('[data-sonner-toast][data-removed="true"]')
    .analyze();
  return results.violations;
}
