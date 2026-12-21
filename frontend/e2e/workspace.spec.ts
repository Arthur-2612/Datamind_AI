import { expect, test } from "@playwright/test";

import { accessibilityViolations, registerViaUi, uniqueEmail } from "./helpers";

// preco 10, 20, 30, 40 -> média 25 (calculada pelo pandas no servidor).
const SALES_CSV = [
  "produto,categoria,preco",
  "Cafe,bebida,10",
  "Pao,padaria,20",
  "Leite,bebida,30",
  "Bolo,padaria,40",
].join("\n");

test("ask about a dataset in the workspace and follow the analysis", async ({ page }) => {
  await registerViaUi(page, "Wanda Workspace", uniqueEmail("workspace"));

  // 1. Um projeto com um dataset pronto
  await page
    .getByRole("navigation", { name: "Main" })
    .getByRole("link", { name: "Projects" })
    .click();
  await page.getByRole("button", { name: "New project" }).click();
  const dialog = page.getByRole("dialog", { name: "New project" });
  await dialog.getByLabel("Name").fill("Cafeteria");
  await dialog.getByRole("button", { name: "Create project" }).click();
  await page.getByRole("link", { name: "Cafeteria" }).click();
  await page
    .getByLabel("Dataset file")
    .first()
    .setInputFiles({ name: "vendas.csv", mimeType: "text/csv", buffer: Buffer.from(SALES_CSV) });
  await expect(page.getByRole("row", { name: /vendas\.csv/ }).getByText("Ready")).toBeVisible({
    timeout: 15_000,
  });

  // 2. O workspace mostra o perfil do dataset escolhido
  await page.getByRole("link", { name: "Open workspace" }).click();
  await expect(page.getByRole("heading", { name: "Workspace" })).toBeVisible();
  const context = page.getByRole("region", { name: "Dataset" });
  await expect(context.getByText("vendas.csv")).toBeVisible();
  await expect(context.getByRole("list", { name: "Columns" }).getByText("preco")).toBeVisible();

  // 3. A primeira mensagem cria a conversa e inicia a análise
  await page.getByRole("textbox", { name: "Message" }).fill("What is the average price?");
  await page.getByRole("button", { name: "Run analysis" }).click();
  const messages = page.getByRole("list", { name: "Messages" });
  await expect(messages.getByText("What is the average price?")).toBeVisible();
  const reply = messages.getByRole("article");
  await expect(reply.getByText("Completed", { exact: true })).toBeVisible({ timeout: 30_000 });

  // 4. A área de execução lista as etapas da mesma análise
  const execution = page.getByRole("region", { name: "Execution" });
  const timeline = execution.getByRole("list", { name: "Timeline" });
  await expect(timeline.getByText("Summary statistics")).toBeVisible();
  await expect(timeline.getByText("Done").first()).toBeVisible();
  await expect(execution.getByRole("region", { name: "Plan diagram" })).toBeVisible();

  // 5. A conversa ganhou o título da primeira mensagem e continua após recarregar
  await page.reload();
  await expect(page.getByLabel("Conversation")).toContainText("What is the average price?");
  await expect(
    page.getByRole("list", { name: "Messages" }).getByText("What is the average price?"),
  ).toBeVisible();

  expect(await accessibilityViolations(page)).toEqual([]);

  // 6. Num celular, as três áreas viram abas
  await page.setViewportSize({ width: 390, height: 844 });
  await expect(page.getByRole("tab", { name: "Chat" })).toHaveAttribute("aria-selected", "true");
  await page.getByRole("button", { name: "Show steps" }).click();
  await expect(page.getByRole("tab", { name: "Execution" })).toHaveAttribute(
    "aria-selected",
    "true",
  );
  await expect(page.getByText("Open the full results")).toBeVisible();
  await page.getByRole("tab", { name: "Chat" }).click();
  await page.setViewportSize({ width: 1280, height: 800 });

  // 7. O cartão leva aos resultados completos, com os números do servidor
  await page.getByRole("link", { name: "Open full analysis" }).click();
  await page.getByRole("tab", { name: "Steps" }).click();
  const stats = page.locator("figure").filter({ hasText: "Summary statistics" });
  await expect(stats.getByRole("row", { name: /preco/ }).getByRole("cell").nth(2)).toHaveText("25");
});

test("the workspace explains what is missing without a ready dataset", async ({ page }) => {
  await registerViaUi(page, "Tom Tabs", uniqueEmail("workspace-tabs"));
  await page.goto("/projects");
  await page.getByRole("button", { name: "New project" }).click();
  const dialog = page.getByRole("dialog", { name: "New project" });
  await dialog.getByLabel("Name").fill("Sem dados");
  await dialog.getByRole("button", { name: "Create project" }).click();
  await page.getByRole("link", { name: "Sem dados" }).click();
  await page.getByRole("link", { name: "Open workspace" }).click();

  // Sem dataset pronto, a tela explica o próximo passo em vez de abrir o chat.
  await expect(page.getByText("No dataset is ready yet")).toBeVisible();
  await expect(page.getByRole("link", { name: "Go to the project" })).toBeVisible();
});
