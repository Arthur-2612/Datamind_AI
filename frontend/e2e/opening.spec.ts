import { expect, test } from "@playwright/test";

import { accessibilityViolations, registerViaUi, uniqueEmail } from "./helpers";

/**
 * A abertura (ADR-0023, item 3): ao abrir o site, o "D" fica pelo menos 1,8 s
 * na tela. Os outros testes rodam com "reduzir movimento"; estes, não.
 */
test.use({ contextOptions: { reducedMotion: "no-preference" } });

const TITLE = { name: "Welcome, Ana" };

test("the opening stays until the logo is complete and a click skips it", async ({ page }) => {
  await registerViaUi(page, "Ana Abertura", uniqueEmail("opening"));
  const opening = page.getByText("Loading your workspace");
  const title = page.getByRole("heading", TITLE);
  await expect(title).toBeVisible();

  // 1. Sem clicar, a abertura dura o tempo combinado.
  await page.reload();
  await expect(opening).toBeVisible();
  const start = Date.now();
  await expect(title).toBeVisible();
  // Uma folga: o relógio do teste começa um pouco depois do da página.
  expect(Date.now() - start).toBeGreaterThan(1_200);
  await expect(opening).toHaveCount(0);

  // 2. Um clique pula a espera. A página já está montada por baixo, invisível:
  //    quando o título existe, o React está de pé e ouve o clique.
  await page.reload();
  await page.getByRole("heading", { ...TITLE, includeHidden: true }).waitFor({ state: "attached" });
  await expect(opening).toBeVisible();
  await page.mouse.click(200, 200);
  await expect(title).toBeVisible({ timeout: 800 });

  // 3. Trocar de página não passa pela abertura.
  await page
    .getByRole("navigation", { name: "Main" })
    .getByRole("link", { name: "Projects" })
    .click();
  await expect(page.getByRole("heading", { level: 1, name: "Projects" })).toBeVisible();
  await expect(opening).toHaveCount(0);
});

test("the background motion can be turned off in the settings", async ({ page }) => {
  await registerViaUi(page, "Ana Movimento", uniqueEmail("motion"));
  await page.goto("/settings");
  const motion = page.getByRole("group", { name: "Background motion" });
  await motion.getByRole("button", { name: "Off" }).click();
  expect(await accessibilityViolations(page)).toEqual([]);

  // A escolha vale para a próxima abertura: nada de espera.
  await page.reload();
  await expect(motion.getByRole("button", { name: "Off" })).toHaveAttribute("aria-pressed", "true");
});
