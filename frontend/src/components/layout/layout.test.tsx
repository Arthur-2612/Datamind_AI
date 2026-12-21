import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { AppShell } from "@/components/layout/app-shell";
import { isActive } from "@/components/layout/navigation";
import { ThemeToggle } from "@/components/layout/theme-toggle";
import { THEME_STORAGE_KEY } from "@/lib/theme";

vi.mock("next/navigation", () => ({ usePathname: () => "/settings/sessions" }));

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
  it("marks the current section and does not link unavailable ones", () => {
    render(<AppShell>content</AppShell>);
    const nav = screen.getByRole("navigation", { name: "Main" });

    expect(within(nav).getByRole("link", { name: "Settings" })).toHaveAttribute(
      "aria-current",
      "page",
    );
    expect(within(nav).getByRole("link", { name: "Projects" })).toHaveAttribute(
      "href",
      "/projects",
    );
    expect(within(nav).getByRole("link", { name: "AI agents" })).toHaveAttribute("href", "/agents");
    const models = within(nav).getByRole("link", { name: "Models, not available yet" });
    expect(models).toHaveAttribute("aria-disabled", "true");
    expect(models).not.toHaveAttribute("href");
  });

  it("collapses the sidebar and remembers the choice", async () => {
    render(<AppShell>content</AppShell>);
    await userEvent.click(screen.getByRole("button", { name: "Collapse sidebar" }));
    expect(screen.getByRole("button", { name: "Expand sidebar" })).toBeInTheDocument();
    expect(localStorage.getItem("dm-sidebar-collapsed")).toBe("1");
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
