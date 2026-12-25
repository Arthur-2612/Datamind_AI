import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { AppShell } from "@/components/layout/app-shell";
import { isActive } from "@/components/layout/navigation";
import { ThemeToggle } from "@/components/layout/theme-toggle";
import { THEME_STORAGE_KEY } from "@/lib/theme";

vi.mock("next/navigation", () => ({ usePathname: () => "/projects/42" }));

beforeEach(() => {
  localStorage.clear();
  delete document.documentElement.dataset["theme"];
});

describe("isActive", () => {
  it("matches the section and its descendants only", () => {
    expect(isActive("/settings", "/settings")).toBe(true);
    expect(isActive("/settings/sessions", "/settings")).toBe(true);
    expect(isActive("/settings-old", "/settings")).toBe(false);
  });
});

describe("AppShell", () => {
  it("links the seven sections and marks the current one", () => {
    render(<AppShell>content</AppShell>);
    const nav = screen.getByRole("navigation", { name: "Main" });
    const links = within(nav).getAllByRole("link");

    expect(links.map((link) => [link.textContent, link.getAttribute("href")])).toEqual([
      ["Overview", "/overview"],
      ["Projects", "/projects"],
      ["Datasets", "/datasets"],
      ["Analyses", "/analyses"],
      ["AI agents", "/agents"],
      ["Models", "/models"],
      ["Reports", "/reports"],
    ]);
    expect(links.filter((link) => link.getAttribute("aria-current") === "page")).toEqual([
      within(nav).getByRole("link", { name: "Projects" }),
    ]);
  });

  it("lets the keyboard skip straight to the content", () => {
    render(<AppShell>content</AppShell>);
    expect(screen.getByRole("link", { name: "Skip to content" })).toHaveAttribute("href", "#main");
    expect(screen.getByRole("main")).toHaveTextContent("content");
  });
});

describe("ThemeToggle", () => {
  it("switches theme on the document and persists it", async () => {
    render(<ThemeToggle />);
    await userEvent.click(screen.getByRole("button", { name: "Switch to light theme" }));
    expect(document.documentElement.dataset["theme"]).toBe("light");
    expect(localStorage.getItem(THEME_STORAGE_KEY)).toBe("light");
    expect(screen.getByRole("button", { name: "Switch to dark theme" })).toBeInTheDocument();
  });
});
