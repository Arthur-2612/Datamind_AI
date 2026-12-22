import { expect, test } from "@playwright/test";

import { accessibilityViolations, registerViaUi, uniqueEmail } from "./helpers";

// Valores escolhidos para conferir de cabeça (ADR-0020):
// a última linha repete a primeira; sem ela, preco = 10, vazio, 30 -> média 20.
const SALES_CSV = ["produto,preco", "Cafe,10", "Pao,", "Leite,30", "Cafe,10"].join("\n");

test("clean a dataset into a new version and analyse either version", async ({ page }) => {
  await registerViaUi(page, "Lia Limpeza", uniqueEmail("cleaning"));

  // 1. Projeto e upload
  await page
    .getByRole("navigation", { name: "Main" })
    .getByRole("link", { name: "Projects" })
    .click();
  await page.getByRole("button", { name: "New project" }).click();
  const newProject = page.getByRole("dialog", { name: "New project" });
  await newProject.getByLabel("Name").fill("Limpeza");
  await newProject.getByRole("button", { name: "Create project" }).click();
  await page.getByRole("link", { name: "Limpeza" }).click();
  await page
    .getByLabel("Dataset file")
    .first()
    .setInputFiles({ name: "vendas.csv", mimeType: "text/csv", buffer: Buffer.from(SALES_CSV) });
  const row = page.getByRole("row", { name: /vendas\.csv/ });
  await expect(row.getByText("Ready")).toBeVisible({ timeout: 15_000 });
  await row.getByRole("link", { name: "vendas.csv" }).click();
  await expect(page.getByRole("heading", { name: "vendas.csv" })).toBeVisible();

  // 2. Montar a receita: os fatos vêm do perfil da versão 1
  await page.getByRole("tab", { name: /Versions/ }).click();
  await expect(page.getByText("From the uploaded file")).toBeVisible();
  await page.getByRole("button", { name: "Clean data" }).click();
  await page.getByLabel("Next step").selectOption({ label: "Remove repeated rows" });
  await page.getByRole("button", { name: "Add step" }).click();
  await expect(page.getByText("Version 1 has 1 repeated row.")).toBeVisible();
  await page.getByLabel("Next step").selectOption({ label: "Fill empty cells" });
  await page.getByRole("button", { name: "Add step" }).click();
  await page.getByLabel("Fill with").selectOption({ label: "The mean" });
  expect(await accessibilityViolations(page)).toEqual([]);

  // 3. Revisar e criar a versão 2
  await page.getByRole("button", { name: "Review cleaning" }).click();
  const review = page.getByRole("alertdialog", { name: "Create version 2?" });
  await expect(review.getByRole("listitem")).toHaveText([
    "Remove repeated rows, keeping the first of each",
    "Fill empty cells in preco with the mean",
  ]);
  expect(await accessibilityViolations(page)).toEqual([]);
  await review.getByRole("button", { name: "Create version 2" }).click();

  // 4. A versão 2 fica pronta com os números calculados pelo servidor
  const newest = page
    .getByRole("list", { name: "Dataset versions" })
    .getByRole("listitem")
    .filter({ hasText: "Version 2" });
  await expect(newest.getByText("Current")).toBeVisible({ timeout: 15_000 });
  await expect(newest).toContainText("Cleaned from version 1");
  await expect(newest).toContainText("3 rows, 2 columns");
  await expect(newest).toContainText("1 row removed");
  await expect(newest).toContainText("1 cell filled with 20");
  // O resumo do dataset passa a mostrar a versão atual.
  const summary = page.locator("dl").first();
  await expect(summary).toContainText(/Version\s*2/);
  await expect(summary).toContainText(/Rows\s*3/);
  expect(await accessibilityViolations(page)).toEqual([]);

  // 5. As linhas de cada versão
  await page.getByRole("tab", { name: /Rows/ }).click();
  await expect(page.getByText("Rows 1–3 of 3")).toBeVisible();
  await page.getByLabel("Show version").selectOption("1");
  await expect(page.getByText("Rows 1–4 of 4")).toBeVisible();

  // 6. Analisar a versão antiga, que continua intacta
  await page.getByLabel("Dataset version").selectOption("1");
  await page.getByRole("button", { name: "Run analysis" }).click();
  await expect(page.getByText(/version 1 of the data/)).toBeVisible();
});
