import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "@playwright/test";

import { PASSWORD, registerViaUi, signOut, uniqueEmail } from "./helpers";

test("visitors without a session are sent to sign in and returned afterwards", async ({ page }) => {
  const email = uniqueEmail("redirect");
  await registerViaUi(page, "Rita Redirect", email);
  await signOut(page);

  await page.goto("/settings");
  await expect(page).toHaveURL(/\/login\?next=%2Fsettings$/);

  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Password", { exact: true }).fill(PASSWORD);
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(page).toHaveURL(/\/settings$/);
  await expect(page.getByRole("heading", { name: "Settings" })).toBeVisible();
});

test("register, see the workspace, sign out and sign back in", async ({ page }) => {
  const email = uniqueEmail("flow");
  await registerViaUi(page, "Ana Souza", email);

  await expect(page.getByRole("heading", { name: "Welcome, Ana" })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Workspace configuration" })).toBeVisible();
  await expect(page.getByText("Upload limit")).toBeVisible();

  // A sessão continua depois de recarregar a página (cookies httpOnly).
  await page.reload();
  await expect(page).toHaveURL(/\/overview$/);
  await expect(page.getByRole("heading", { name: "Welcome, Ana" })).toBeVisible();

  await signOut(page);
  await page.goto("/overview");
  await expect(page).toHaveURL(/\/login/);

  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Password", { exact: true }).fill(PASSWORD);
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(page).toHaveURL(/\/overview$/);
});

test("wrong credentials show one message without revealing which field was wrong", async ({
  page,
}) => {
  await page.goto("/login");
  await page.getByLabel("Email").fill(uniqueEmail("nobody"));
  await page.getByLabel("Password", { exact: true }).fill("not the password");
  await page.getByRole("button", { name: "Sign in" }).click();
  // Next.js adds its own empty route announcer with role=alert; scope to the form.
  await expect(page.locator("form").getByRole("alert")).toHaveText("Invalid email or password.");
  await expect(page.getByLabel("Email")).not.toHaveAttribute("aria-invalid");
});

test("registering an existing email points at the email field", async ({ page, browser }) => {
  const email = uniqueEmail("taken");
  await registerViaUi(page, "First Owner", email);

  const other = await browser.newPage();
  await other.goto("/register");
  await other.getByLabel("Name").fill("Second Person");
  await other.getByLabel("Email").fill(email);
  await other.getByLabel("Password", { exact: true }).fill(PASSWORD);
  await other.getByRole("button", { name: "Create account" }).click();
  await expect(other.getByLabel("Email")).toHaveAttribute("aria-invalid", "true");
  await expect(other.getByText("An account with this email already exists.")).toBeVisible();
  await other.close();
});

test("another session can be signed out from settings", async ({ page, browser }) => {
  const email = uniqueEmail("sessions");
  await registerViaUi(page, "Sam Sessions", email);

  const second = await browser.newContext();
  const secondPage = await second.newPage();
  await secondPage.goto("/login");
  await secondPage.getByLabel("Email").fill(email);
  await secondPage.getByLabel("Password", { exact: true }).fill(PASSWORD);
  await secondPage.getByRole("button", { name: "Sign in" }).click();
  await expect(secondPage).toHaveURL(/\/overview$/);

  await page.goto("/settings");
  await page.getByRole("tab", { name: "Security" }).click();
  const sessions = page.getByRole("list").filter({ hasText: "This device" });
  await expect(sessions.getByRole("listitem")).toHaveCount(2);
  await sessions.getByRole("button", { name: "Sign out" }).click();
  await page.getByRole("button", { name: "Sign out session" }).click();
  await expect(sessions.getByRole("listitem")).toHaveCount(1);

  // The revoked device is sent back to sign in on its next request.
  await secondPage.reload();
  await expect(secondPage).toHaveURL(/\/login\?next=%2Foverview&reason=session_expired$/);
  await expect(secondPage.getByText("Your session ended.")).toBeVisible();
  await second.close();
});

test.describe("accessibility", () => {
  for (const path of ["/login", "/register", "/forgot-password"]) {
    test(`${path} has no detectable WCAG A/AA violations`, async ({ page }) => {
      await page.goto(path);
      await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
      const results = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa"]).analyze();
      expect(results.violations).toEqual([]);
    });
  }

  test("the signed-in overview has no detectable WCAG A/AA violations", async ({ page }) => {
    await registerViaUi(page, "Alex Access", uniqueEmail("a11y"));
    await expect(page.getByText("Upload limit")).toBeVisible();
    const results = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa"]).analyze();
    expect(results.violations).toEqual([]);
  });
});
