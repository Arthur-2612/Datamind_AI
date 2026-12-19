import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "@playwright/test";

import { registerViaUi, uniqueEmail } from "./helpers";

// Arquivo pequeno com valores conhecidos: dá para conferir o perfil de cabeça.
// preco: 10, 20, 30, 40 -> média 25; quantidade tem um valor vazio.
const SALES_CSV = [
  "produto,categoria,preco,quantidade",
  "Cafe,bebida,10,3",
  "Pao,padaria,20,",
  "Leite,bebida,30,5",
  "Bolo,padaria,40,1",
].join("\n");

test("create a project, upload a CSV and explore its profile", async ({ page }) => {
  await registerViaUi(page, "Diego Dados", uniqueEmail("datasets"));

  // 1. Criar o projeto
  await page
    .getByRole("navigation", { name: "Main" })
    .getByRole("link", { name: "Projects" })
    .click();
  await expect(page.getByRole("heading", { name: "No projects yet" })).toBeVisible();
  await page.getByRole("button", { name: "New project" }).click();
  // Páginas visitadas antes ficam ocultas na memória do Next; por isso
  // procuramos os campos dentro do diálogo aberto.
  const dialog = page.getByRole("dialog", { name: "New project" });
  await dialog.getByLabel("Name").fill("Vendas da padaria");
  await dialog.getByLabel("Description").fill("Quanto vendemos por categoria?");
  await dialog.getByRole("button", { name: "Create project" }).click();
  await page.getByRole("link", { name: "Vendas da padaria" }).click();
  await expect(page.getByRole("heading", { name: "Vendas da padaria" })).toBeVisible();

  // 2. Um arquivo de formato errado é recusado antes do envio
  await page
    .getByLabel("Dataset file")
    .first()
    .setInputFiles({
      name: "notas.txt",
      mimeType: "text/plain",
      buffer: Buffer.from("texto"),
    });
  await expect(page.getByText("notas.txt is not a supported file")).toBeVisible();

  // 3. Enviar o CSV e esperar o processamento terminar
  await page
    .getByLabel("Dataset file")
    .first()
    .setInputFiles({
      name: "vendas.csv",
      mimeType: "text/csv",
      buffer: Buffer.from(SALES_CSV),
    });
  const row = page.getByRole("row", { name: /vendas\.csv/ });
  await expect(row.getByText("Ready")).toBeVisible({ timeout: 15_000 });
  await expect(row.getByText("4 × 4")).toBeVisible();

  // 4. Explorar o perfil calculado pelo servidor
  await row.getByRole("link", { name: "vendas.csv" }).click();
  await expect(page.getByRole("heading", { name: "vendas.csv" })).toBeVisible();
  const price = page
    .getByRole("listitem")
    .filter({ has: page.getByRole("heading", { name: "preco" }) });
  // Valores esperados conferidos à mão: média 25, desvio padrão amostral 12.91.
  await expect(price.locator("dt:text-is('Mean') + dd")).toHaveText("25");
  await expect(price.locator("dt:text-is('Std. deviation') + dd")).toHaveText("12.91");
  await expect(price.locator("dt:text-is('Maximum') + dd")).toHaveText("40");
  await expect(
    page
      .getByRole("listitem")
      .filter({ has: page.getByRole("heading", { name: "quantidade" }) })
      .getByText(/1 empty \(25%\)/),
  ).toBeVisible();

  await page.getByRole("tab", { name: "Rows" }).click();
  await expect(page.getByText("Rows 1–4 of 4")).toBeVisible();
  await expect(page.getByRole("cell", { name: "Leite" })).toBeVisible();

  const accessibility = await new AxeBuilder({ page }).analyze();
  expect(accessibility.violations).toEqual([]);

  // 5. A visão geral mostra os números reais
  await page
    .getByRole("navigation", { name: "Main" })
    .getByRole("link", { name: "Overview" })
    .click();
  await expect(page.getByRole("heading", { name: "Recent datasets" })).toBeVisible();
  await expect(page.getByRole("link", { name: "vendas.csv" })).toBeVisible();

  // 6. Apagar o dataset
  await page.getByRole("link", { name: "vendas.csv" }).click();
  await page.getByRole("button", { name: "Delete" }).click();
  await page.getByRole("button", { name: "Delete dataset" }).click();
  await expect(page.getByRole("heading", { name: "Vendas da padaria" })).toBeVisible();
  await expect(page.getByRole("heading", { name: "No datasets in this project" })).toBeVisible();
});
