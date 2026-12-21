import { readFile } from "node:fs/promises";

import { expect, test } from "@playwright/test";

import { accessibilityViolations, registerViaUi, uniqueEmail } from "./helpers";

test("train a model twice, predict with it and compare the versions", async ({ page }) => {
  // preco = 10 x quantidade: a regressão linear acerta qualquer previsão.
  const csv = ["quantidade,cor,preco"];
  for (let i = 0; i < 40; i++) csv.push(`${i % 17},${i % 2 ? "azul" : "verde"},${10 * (i % 17)}`);

  await registerViaUi(page, "Mario Modelos", uniqueEmail("models"));
  await page
    .getByRole("navigation", { name: "Main" })
    .getByRole("link", { name: "Projects" })
    .click();
  await page.getByRole("button", { name: "New project" }).click();
  const dialog = page.getByRole("dialog", { name: "New project" });
  await dialog.getByLabel("Name").fill("Modelos");
  await dialog.getByRole("button", { name: "Create project" }).click();
  await page.getByRole("link", { name: "Modelos" }).click();
  await expect(page.getByRole("heading", { name: "Modelos" })).toBeVisible();
  await page
    .getByLabel("Dataset file")
    .first()
    .setInputFiles({
      name: "precos.csv",
      mimeType: "text/csv",
      buffer: Buffer.from(csv.join("\n")),
    });
  const row = page.getByRole("row", { name: /precos\.csv/ });
  await expect(row.getByText("Ready")).toBeVisible({ timeout: 15_000 });
  await row.getByRole("link", { name: "precos.csv" }).click();
  await expect(page).toHaveURL(/\/datasets\/[\w-]+$/);
  const datasetUrl = page.url();

  // 1. Dois treinos do mesmo alvo: versões 1 e 2
  for (let run = 0; run < 2; run++) {
    await page.goto(datasetUrl);
    await page.getByRole("radio", { name: /Machine learning/ }).check();
    await page.getByLabel("Column to predict").selectOption("preco");
    await page.getByRole("button", { name: "Run analysis" }).click();
    await expect(page).toHaveURL(/\/analyses\/[\w-]+$/);
    await expect(page.getByText("Completed", { exact: true }).first()).toBeVisible({
      timeout: 60_000,
    });
  }

  // 2. A lista mostra as duas versões; comparadas, nenhuma métrica difere
  await page
    .getByRole("navigation", { name: "Main" })
    .getByRole("link", { name: "Models" })
    .click();
  await expect(page.getByRole("link", { name: "preco v2" })).toBeVisible();
  await page.getByRole("checkbox", { name: "Compare preco v2" }).check();
  await page.getByRole("checkbox", { name: "Compare preco v1" }).check();
  const comparison = page.getByRole("region", { name: "Comparison" });
  await expect(comparison.getByRole("row", { name: /Test R²/ })).toBeVisible();
  expect(await accessibilityViolations(page)).toEqual([]);

  // 3. Previsão de uma linha: 3 x 10 = 30
  await page.getByRole("link", { name: "preco v2" }).click();
  await expect(page.getByRole("heading", { level: 1, name: "preco v2" })).toBeVisible();
  const form = page.getByRole("form", { name: "Predict one row" });
  await form.getByLabel("quantidade").fill("3");
  await form.getByLabel("cor").fill("azul");
  await form.getByRole("button", { name: "Predict" }).click();
  await expect(form.getByRole("status")).toContainText("Predicted preco30");

  // Valor errado: o servidor diz qual coluna e por quê
  await form.getByLabel("quantidade").fill("muitos");
  await form.getByRole("button", { name: "Predict" }).click();
  await expect(form.getByRole("alert")).toContainText("quantidade: 'muitos' is not a number.");

  // 4. Previsão de um arquivo, baixado com a coluna nova
  await page.getByLabel("CSV file to predict").setInputFiles({
    name: "novos.csv",
    mimeType: "text/csv",
    buffer: Buffer.from("quantidade,cor\n1,azul\n2,verde\n"),
  });
  await page.getByRole("button", { name: "Predict file" }).click();
  await expect(page.getByText("Predicted 2 rows.")).toBeVisible();
  const download = page.waitForEvent("download");
  await page.getByRole("button", { name: "Download predictions" }).click();
  const file = await download;
  expect(file.suggestedFilename()).toBe("preco-v2-predictions.csv");
  const lines = (await readFile((await file.path())!, "utf-8")).trim().split(/\r?\n/);
  expect(lines[0]).toBe("quantidade,cor,predicted_preco");
  expect(lines.slice(1).map((line) => Math.round(Number(line.split(",")[2])))).toEqual([10, 20]);

  expect(await accessibilityViolations(page)).toEqual([]);
});
