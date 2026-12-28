import { expect, test } from "@playwright/test";

import { accessibilityViolations, registerViaUi, uniqueEmail } from "./helpers";

// Mesmo arquivo do teste de datasets: preco 10, 20, 30, 40 -> média 25,
// desvio padrão amostral 12.91. Sem modelo de linguagem, o plano é o template.
const SALES_CSV = [
  "produto,categoria,preco,quantidade",
  "Cafe,bebida,10,3",
  "Pao,padaria,20,",
  "Leite,bebida,30,5",
  "Bolo,padaria,40,1",
].join("\n");

test("run an exploratory analysis and read numbers computed by the server", async ({ page }) => {
  // A política de segurança (CSP) bloqueia scripts e estilos de fora; se algo
  // da página for bloqueado, o navegador avisa no console. Os gráficos (Plotly)
  // são o caso mais provável, por isso a conferência fica neste teste.
  const blocked: string[] = [];
  page.on("console", (message) => {
    if (message.text().includes("Content Security Policy")) blocked.push(message.text());
  });
  await registerViaUi(page, "Ana Analista", uniqueEmail("analyses"));

  // 1. Preparar um projeto com um dataset pronto
  await page
    .getByRole("navigation", { name: "Main" })
    .getByRole("link", { name: "Projects" })
    .click();
  await page.getByRole("button", { name: "New project" }).click();
  const dialog = page.getByRole("dialog", { name: "New project" });
  await dialog.getByLabel("Name").fill("Padaria");
  await dialog.getByRole("button", { name: "Create project" }).click();
  await page.getByRole("link", { name: "Padaria" }).click();
  await page
    .getByLabel("Dataset file")
    .first()
    .setInputFiles({ name: "vendas.csv", mimeType: "text/csv", buffer: Buffer.from(SALES_CSV) });
  const row = page.getByRole("row", { name: /vendas\.csv/ });
  await expect(row.getByText("Ready")).toBeVisible({ timeout: 15_000 });
  await row.getByRole("link", { name: "vendas.csv" }).click();

  // 2. Iniciar a análise exploratória
  await expect(page.getByText("No analyses of this dataset yet.")).toBeVisible();
  await expect(page.getByRole("radio", { name: /Exploratory analysis/ })).toBeChecked();
  await page.getByRole("button", { name: "Run analysis" }).click();

  // 3. A página da análise se atualiza sozinha até terminar
  await expect(page.getByText("Completed", { exact: true })).toBeVisible({ timeout: 30_000 });
  // Ao terminar, o título pode virar o achado principal; o tipo segue no cabeçalho.
  await expect(page.getByRole("main").getByText("Exploratory analysis").first()).toBeVisible();
  await expect(page.getByText(/Plan from the fixed template/)).toBeVisible();
  await expect(page.getByText(/the results have no written interpretation/)).toBeVisible();

  // 4. O relatório traz os destaques de cada etapa
  const report = page.getByRole("region", { name: "Report" });
  await expect(report.getByText("Column overview")).toBeVisible();

  // 5. Os números vêm do pandas no servidor (aba "Steps")
  await page.getByRole("tab", { name: "Steps" }).click();
  const stats = page.locator("figure").filter({ hasText: "Summary statistics" });
  const preco = stats.getByRole("row", { name: /preco/ });
  await expect(preco.getByRole("cell").nth(2)).toHaveText("25");
  await expect(preco.getByRole("cell").nth(3)).toHaveText("12.91");
  await expect(
    page.getByRole("heading", { name: /Most common values of categoria/ }),
  ).toBeVisible();

  // 6. Os gráficos são desenhados pelo Plotly com os mesmos números
  const histogram = page.locator("figure").filter({ hasText: "Distribution of preco" });
  await expect(histogram.locator(".js-plotly-plot .main-svg").first()).toBeVisible();
  await histogram.getByText("Chart data as a table").click();
  await expect(histogram.getByRole("columnheader", { name: "preco (bin center)" })).toBeVisible();

  expect(await accessibilityViolations(page)).toEqual([]);

  // 7. O plano e a linha do tempo mostram os mesmos passos, com duração
  await page.getByRole("tab", { name: "Plan & timeline" }).click();
  await expect(
    page.getByRole("region", { name: "Plan diagram" }).getByText("Summary statistics"),
  ).toBeVisible();
  const timeline = page.getByRole("list", { name: "Timeline" });
  const statsRow = timeline.getByRole("listitem").filter({ hasText: "Summary statistics" });
  await expect(statsRow.getByText("Done")).toBeVisible();
  await expect(statsRow).toContainText(/Data analyst, .*\d+(\.\d)? (ms|s)/);
  await expect(page.getByText(/Started at .*ended at .* after /)).toBeVisible();
  expect(await accessibilityViolations(page)).toEqual([]);
  expect(blocked).toEqual([]);

  // 8. Os eventos passam pelo servidor do Next.js sem compressão: com gzip,
  //    o stream inteiro seria acumulado e nada chegaria ao vivo.
  const analysisId = page.url().split("/").at(-1)!;
  const stream = await page.request.get(`/api/v1/analyses/${analysisId}/events`);
  expect(stream.headers()["content-type"]).toContain("text/event-stream");
  expect(stream.headers()["content-encoding"]).toBeUndefined();
  expect(await stream.text()).toContain("event: analysis.completed");

  // 9. A análise aparece na lista geral
  await page
    .getByRole("navigation", { name: "Main" })
    .getByRole("link", { name: "Analyses" })
    .click();
  const listed = page.getByRole("row", { name: /Exploratory analysis/ });
  await expect(listed.getByText("vendas.csv")).toBeVisible();
  await expect(listed.getByText("Completed")).toBeVisible();

  // 10. O monitoramento conta os passos que rodaram: o modelo fixo da análise
  //     exploratória tem 3 passos do Data engineer, todos concluídos.
  await page
    .getByRole("navigation", { name: "Main" })
    .getByRole("link", { name: "AI agents" })
    .click();
  const engineer = page.getByLabel("Data engineer metrics");
  await expect(engineer.getByRole("definition").first()).toHaveText("3");
  await expect(engineer.getByText("100%")).toBeVisible();
  await expect(page.getByLabel("Statistician metrics")).toHaveCount(0);
  expect(await accessibilityViolations(page)).toEqual([]);
});

test("train models for a chosen column", async ({ page }) => {
  // preco é quase 10 x quantidade em 40 linhas: o modelo deve achar a relação.
  const csv = ["quantidade,cor,preco"];
  for (let i = 0; i < 40; i++)
    csv.push(`${i % 17},${i % 2 ? "azul" : "verde"},${10 * (i % 17) + (i % 3)}`);

  await registerViaUi(page, "Ana Analista", uniqueEmail("ml"));
  await page
    .getByRole("navigation", { name: "Main" })
    .getByRole("link", { name: "Projects" })
    .click();
  await page.getByRole("button", { name: "New project" }).click();
  const dialog = page.getByRole("dialog", { name: "New project" });
  await dialog.getByLabel("Name").fill("Precos");
  await dialog.getByRole("button", { name: "Create project" }).click();
  await page.getByRole("link", { name: "Precos" }).click();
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

  await page.getByRole("radio", { name: /Machine learning/ }).check();
  await page.getByLabel("Column to predict").selectOption("preco");
  await page.getByRole("button", { name: "Run analysis" }).click();

  await expect(page.getByText("Completed", { exact: true })).toBeVisible({ timeout: 60_000 });

  // O título vira o achado. Ele é montado procurando os fatos do servidor pelo
  // rótulo, nos dois idiomas (ADR-0023): se o backend mudar um texto, falha aqui.
  const title = page.getByRole("heading", { level: 1 });
  await expect(title).toHaveText(/ predicts preco and is off by [\d.]+ on average$/);
  const language = page.getByRole("group", { name: "Language" });
  await language.getByRole("button", { name: /^PT/ }).click();
  await expect(title).toHaveText(/ prevê preco e erra [\d,]+ em média$/);
  await page.getByRole("group", { name: "Idioma" }).getByRole("button", { name: /^EN/ }).click();
  await expect(title).toHaveText(/ predicts preco /);

  await page.getByRole("tab", { name: "Steps" }).click();
  const step = page.getByRole("listitem").filter({ hasText: "Models that predict preco" });
  await expect(step.getByText("ML engineer")).toBeVisible();
  await expect(step.getByText("regression", { exact: true })).toBeVisible();
  await expect(step.getByRole("row", { name: /Baseline \(mean\)/ })).toBeVisible();
});

test("cancel an analysis while it runs and keep the finished steps", async ({ page }) => {
  test.setTimeout(90_000);
  // O cancelamento vale entre um passo e outro: o passo que está rodando
  // termina primeiro. A detecção de anomalias termina com dois passos pesados
  // (Isolation Forest e LOF), que rodam num processo isolado. O arquivo tem
  // 100 mil linhas para o primeiro deles durar uns 3 segundos: o clique chega
  // de 1 a 2 segundos depois do início e ainda encontra o último por fazer.
  const csv = ["a,b,c,cor,alvo"];
  for (let i = 0; i < 100_000; i++) {
    csv.push(`${i % 97},${(i * 7) % 53},${(i * 13) % 31},${i % 3 ? "azul" : "verde"},${i % 89}`);
  }

  await registerViaUi(page, "Caio Cancela", uniqueEmail("cancel"));
  await page
    .getByRole("navigation", { name: "Main" })
    .getByRole("link", { name: "Projects" })
    .click();
  await page.getByRole("button", { name: "New project" }).click();
  const dialog = page.getByRole("dialog", { name: "New project" });
  await dialog.getByLabel("Name").fill("Cancelamento");
  await dialog.getByRole("button", { name: "Create project" }).click();
  await page.getByRole("link", { name: "Cancelamento" }).click();
  await page
    .getByLabel("Dataset file")
    .first()
    .setInputFiles({
      name: "grande.csv",
      mimeType: "text/csv",
      buffer: Buffer.from(csv.join("\n")),
    });
  const row = page.getByRole("row", { name: /grande\.csv/ });
  await expect(row.getByText("Ready")).toBeVisible({ timeout: 15_000 });
  await row.getByRole("link", { name: "grande.csv" }).click();

  await page.getByRole("radio", { name: /Anomaly detection/ }).check();
  await page.getByRole("button", { name: "Run analysis" }).click();

  await page.getByRole("button", { name: "Cancel analysis" }).click();
  await expect(page.getByText("Cancellation requested")).toBeVisible();
  await expect(
    page.getByText("The analysis was cancelled. Steps that finished before keep their results."),
  ).toBeVisible({ timeout: 60_000 });
  // Depois de cancelada, não há mais o que cancelar.
  await expect(page.getByRole("button", { name: "Cancel analysis" })).toHaveCount(0);
  expect(await accessibilityViolations(page)).toEqual([]);
});
