import { expect, test } from "@playwright/test";

import { accessibilityViolations, registerViaUi, uniqueEmail } from "./helpers";

const SALES_CSV = ["produto,preco", "Cafe,10", "Pao,20", "Leite,30"].join("\n");

test("switch the whole site, including computed results, to Portuguese", async ({ page }) => {
  await registerViaUi(page, "Ana Idiomas", uniqueEmail("i18n"));

  // Um dataset pronto e uma análise de qualidade, ainda em inglês
  await page
    .getByRole("navigation", { name: "Main" })
    .getByRole("link", { name: "Projects" })
    .click();
  await page.getByRole("button", { name: "New project" }).click();
  const dialog = page.getByRole("dialog", { name: "New project" });
  await dialog.getByLabel("Name").fill("Mercado");
  await dialog.getByRole("button", { name: "Create project" }).click();
  await page.getByRole("link", { name: "Mercado" }).click();
  await page
    .getByLabel("Dataset file")
    .first()
    .setInputFiles({ name: "vendas.csv", mimeType: "text/csv", buffer: Buffer.from(SALES_CSV) });
  const row = page.getByRole("row", { name: /vendas\.csv/ });
  await expect(row.getByText("Ready")).toBeVisible({ timeout: 15_000 });
  await row.getByRole("link", { name: "vendas.csv" }).click();
  await page.getByRole("radio", { name: /Data quality check/ }).check();
  await page.getByRole("button", { name: "Run analysis" }).click();
  await expect(page.getByText("Completed", { exact: true })).toBeVisible({ timeout: 30_000 });
  const report = page.getByRole("region", { name: "Report" });
  await expect(report.getByText("Column overview")).toBeVisible();

  // Trocar para português: a interface e os resultados calculados mudam juntos
  await page.getByRole("button", { name: /^PT/ }).click();
  await expect(page.locator("html")).toHaveAttribute("lang", "pt-BR");
  // O título da aba vem do servidor: durante a troca ele some por uns 0,3 s, e a
  // conferência de acessibilidade lá embaixo não pode cair nesse instante.
  await expect(page).toHaveTitle("Análise | DataMind AI");
  await expect(page.getByText("Concluída", { exact: true })).toBeVisible();
  const relatorio = page.getByRole("region", { name: "Relatório" });
  await expect(relatorio.getByText("Visão geral das colunas")).toBeVisible();
  await expect(relatorio.getByText("Linhas", { exact: true }).first()).toBeVisible();
  // Os nomes das colunas do arquivo são dados: não mudam
  await page.getByRole("tab", { name: "Passos" }).click();
  await expect(page.getByRole("cell", { name: "produto", exact: true }).first()).toBeVisible();
  expect(await accessibilityViolations(page)).toEqual([]);

  // A escolha fica salva: a próxima página já chega em português
  await page.reload();
  await expect(page.getByRole("button", { name: /^PT/ })).toHaveAttribute("aria-pressed", "true");
  await expect(page).toHaveTitle(/\| DataMind AI$/);
  await page
    .getByRole("navigation", { name: "Principal" })
    .getByRole("link", { name: "Projetos" })
    .click();
  await expect(page.getByRole("heading", { name: "Projetos" })).toBeVisible();

  // E volta para o inglês
  await page.getByRole("button", { name: /^EN/ }).click();
  await expect(page.getByRole("heading", { name: "Projects" })).toBeVisible();
  await expect(page.locator("html")).toHaveAttribute("lang", "en");
});
