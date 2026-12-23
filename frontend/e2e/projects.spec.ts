import { expect, test } from "@playwright/test";

import { accessibilityViolations, registerViaUi, uniqueEmail } from "./helpers";

test("create, rename and delete a project, and keep it hidden from other people", async ({
  page,
  browser,
}) => {
  await registerViaUi(page, "Paula Projetos", uniqueEmail("projects"));
  await page
    .getByRole("navigation", { name: "Main" })
    .getByRole("link", { name: "Projects" })
    .click();

  // 1. Criar
  await page.getByRole("button", { name: "New project" }).click();
  const create = page.getByRole("dialog", { name: "New project" });
  await create.getByLabel("Name").fill("Vendas 2026");
  await create.getByRole("button", { name: "Create project" }).click();
  await expect(page.getByRole("link", { name: "Vendas 2026" })).toBeVisible();
  expect(await accessibilityViolations(page)).toEqual([]);

  // 2. Renomear
  await page.getByRole("button", { name: "Actions for Vendas 2026" }).click();
  await page.getByRole("menuitem", { name: "Edit project" }).click();
  const edit = page.getByRole("dialog", { name: "Edit project" });
  await edit.getByLabel("Name").fill("Vendas do primeiro semestre");
  await edit.getByRole("button", { name: "Save project" }).click();
  const renamed = page.getByRole("link", { name: "Vendas do primeiro semestre" });
  await expect(renamed).toBeVisible();
  await expect(page.getByRole("link", { name: "Vendas 2026" })).toHaveCount(0);

  // 3. Outra pessoa abre o link do projeto e vê "não encontrado" (404),
  //    sem saber se o projeto existe.
  await renamed.click();
  // O cartão da lista também tem esse título: esperamos a página do projeto abrir.
  await expect(page).toHaveURL(/\/projects\/[^/]+$/);
  await expect(
    page.getByRole("heading", { level: 1, name: "Vendas do primeiro semestre" }),
  ).toBeVisible();
  const projectUrl = page.url();
  const stranger = await browser.newContext();
  const strangerPage = await stranger.newPage();
  await registerViaUi(strangerPage, "Bruno Curioso", uniqueEmail("stranger"));
  await strangerPage.goto(projectUrl);
  await expect(strangerPage.getByRole("heading", { name: "Project not found" })).toBeVisible();
  await expect(strangerPage.getByText("Vendas do primeiro semestre")).toHaveCount(0);
  expect(await accessibilityViolations(strangerPage)).toEqual([]);
  await stranger.close();

  // 4. Excluir pede confirmação; cancelar mantém o projeto
  await page.getByRole("button", { name: "Actions for Vendas do primeiro semestre" }).click();
  await page.getByRole("menuitem", { name: "Delete project" }).click();
  const confirm = page.getByRole("alertdialog", { name: "Delete Vendas do primeiro semestre?" });
  await expect(confirm).toBeVisible();
  expect(await accessibilityViolations(page)).toEqual([]);
  await confirm.getByRole("button", { name: "Cancel" }).click();
  await expect(page.getByRole("heading", { name: "Vendas do primeiro semestre" })).toBeVisible();

  await page.getByRole("button", { name: "Actions for Vendas do primeiro semestre" }).click();
  await page.getByRole("menuitem", { name: "Delete project" }).click();
  await page.getByRole("button", { name: "Delete project" }).click();
  await expect(page).toHaveURL(/\/projects$/);
  await expect(page.getByRole("heading", { name: "No projects yet" })).toBeVisible();
});
