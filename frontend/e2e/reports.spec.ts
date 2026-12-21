import { readFile } from "node:fs/promises";

import { expect, test } from "@playwright/test";

import { accessibilityViolations, registerViaUi, uniqueEmail } from "./helpers";

const SALES_CSV = [
  "produto,categoria,preco",
  "Cafe,bebida,10",
  "Pao,padaria,20",
  "Leite,bebida,30",
  "Bolo,padaria,40",
].join("\n");

test("read a report and download it as PDF and CSV", async ({ page }) => {
  await registerViaUi(page, "Rita Reports", uniqueEmail("reports"));

  // 1. Uma análise concluída
  await page
    .getByRole("navigation", { name: "Main" })
    .getByRole("link", { name: "Projects" })
    .click();
  await page.getByRole("button", { name: "New project" }).click();
  const dialog = page.getByRole("dialog", { name: "New project" });
  await dialog.getByLabel("Name").fill("Relatorios");
  await dialog.getByRole("button", { name: "Create project" }).click();
  await page.getByRole("link", { name: "Relatorios" }).click();
  await expect(page.getByRole("heading", { name: "Relatorios" })).toBeVisible();
  await page
    .getByLabel("Dataset file")
    .first()
    .setInputFiles({ name: "vendas.csv", mimeType: "text/csv", buffer: Buffer.from(SALES_CSV) });
  const row = page.getByRole("row", { name: /vendas\.csv/ });
  await expect(row.getByText("Ready")).toBeVisible({ timeout: 15_000 });
  await row.getByRole("link", { name: "vendas.csv" }).click();
  await expect(page).toHaveURL(/\/datasets\/[\w-]+$/);
  await page.getByRole("radio", { name: /Exploratory analysis/ }).check();
  await page.getByRole("button", { name: "Run analysis" }).click();
  await expect(page).toHaveURL(/\/analyses\/[\w-]+$/);
  await expect(page.getByText("Completed", { exact: true }).first()).toBeVisible({
    timeout: 30_000,
  });

  // 2. A lista de relatórios mostra a análise
  await page
    .getByRole("navigation", { name: "Main" })
    .getByRole("link", { name: "Reports" })
    .click();
  await expect(page.getByRole("heading", { level: 1, name: "Reports" })).toBeVisible();
  await page.getByRole("link", { name: "Exploratory analysis report" }).click();
  await expect(page).toHaveURL(/\/reports\/[\w-]+$/);
  await expect(
    page.getByRole("heading", { level: 1, name: "Exploratory analysis report" }),
  ).toBeVisible();

  // 3. O PDF baixa de verdade
  const pdfDownload = page.waitForEvent("download");
  await page.getByRole("button", { name: "Download PDF" }).click();
  const pdf = await pdfDownload;
  expect(pdf.suggestedFilename()).toBe("vendas-csv-exploratory-analysis-report.pdf");
  const pdfBytes = await readFile((await pdf.path())!);
  expect(pdfBytes.subarray(0, 4).toString()).toBe("%PDF");

  // 4. Uma tabela em CSV, com as mesmas colunas da tela
  const step = page.getByRole("region", { name: "Column overview" });
  const firstTable = step.getByRole("table").first();
  const headers = await firstTable.getByRole("columnheader").allTextContents();
  const csvDownload = page.waitForEvent("download");
  await step
    .getByRole("button", { name: /^CSV download of/ })
    .first()
    .click();
  const csv = await csvDownload;
  expect(csv.suggestedFilename()).toMatch(/\.csv$/);
  const text = await readFile((await csv.path())!, "utf-8");
  expect(text.split(/\r?\n/)[0]).toBe(headers.join(","));

  expect(await accessibilityViolations(page)).toEqual([]);
});
