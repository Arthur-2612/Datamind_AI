import { expect, test } from "@playwright/test";

import { accessibilityViolations, registerViaUi, uniqueEmail } from "./helpers";

const SALES_CSV = [
  "produto,categoria,preco",
  "Cafe,bebida,10",
  "Pao,padaria,20",
  "Leite,bebida,30",
  "Bolo,padaria,40",
].join("\n");

test("filter the history and compare two analyses", async ({ page }) => {
  await registerViaUi(page, "Hugo History", uniqueEmail("history"));

  // 1. Duas análises do mesmo dataset: exploratória e qualidade dos dados
  await page
    .getByRole("navigation", { name: "Main" })
    .getByRole("link", { name: "Projects" })
    .click();
  await page.getByRole("button", { name: "New project" }).click();
  const dialog = page.getByRole("dialog", { name: "New project" });
  await dialog.getByLabel("Name").fill("Historico");
  await dialog.getByRole("button", { name: "Create project" }).click();
  await page.getByRole("link", { name: "Historico" }).click();
  await expect(page.getByRole("heading", { name: "Historico" })).toBeVisible();
  await page
    .getByLabel("Dataset file")
    .first()
    .setInputFiles({ name: "vendas.csv", mimeType: "text/csv", buffer: Buffer.from(SALES_CSV) });
  const row = page.getByRole("row", { name: /vendas\.csv/ });
  await expect(row.getByText("Ready")).toBeVisible({ timeout: 15_000 });
  await row.getByRole("link", { name: "vendas.csv" }).click();
  await expect(page).toHaveURL(/\/datasets\/[\w-]+$/);
  const datasetUrl = page.url();

  for (const type of ["Exploratory analysis", "Data quality check"]) {
    await page.goto(datasetUrl);
    await page.getByRole("radio", { name: new RegExp(type) }).check();
    await page.getByRole("button", { name: "Run analysis" }).click();
    await expect(page).toHaveURL(/\/analyses\/[\w-]+$/);
    // O primeiro "Completed" da página é o selo do cabeçalho da análise.
    await expect(page.getByText("Completed", { exact: true }).first()).toBeVisible({
      timeout: 30_000,
    });
    // Ao terminar, o título pode virar o achado principal; o tipo segue no cabeçalho.
    await expect(page.getByRole("main").getByText(type).first()).toBeVisible();
  }

  // 2. A tela de análises lista as duas e filtra pelo tipo
  await page
    .getByRole("navigation", { name: "Main" })
    .getByRole("link", { name: "Analyses" })
    .click();
  const table = page.getByRole("table");
  await expect(table.getByRole("row")).toHaveCount(3); // cabeçalho + 2
  await page.getByLabel("Analysis", { exact: true }).selectOption("data_quality");
  await expect(table.getByRole("row")).toHaveCount(2);
  await expect(table.getByRole("link", { name: "Data quality check" })).toBeVisible();
  await page.getByRole("button", { name: "Clear filters" }).click();
  await expect(table.getByRole("row")).toHaveCount(3);

  // 3. Lado a lado, o mesmo fato calculado (linhas do arquivo) aparece nas duas
  for (const checkbox of await page.getByRole("checkbox", { name: /^Compare/ }).all()) {
    await checkbox.check();
  }
  const comparison = page.getByRole("region", { name: "Comparison" });
  const rows = comparison
    .getByRole("row")
    .filter({ hasText: "Column overview" })
    .filter({ has: page.getByText("Rows", { exact: true }) });
  await expect(rows.getByRole("cell").nth(1)).toHaveText("4");
  await expect(rows.getByRole("cell").nth(2)).toHaveText("4");

  expect(await accessibilityViolations(page)).toEqual([]);
});
