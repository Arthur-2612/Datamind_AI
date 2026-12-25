import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { SettingsView } from "./settings-view";

vi.mock("@/features/auth/api", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/features/auth/api")>()),
  useCurrentUser: () => ({ data: { id: "u1", full_name: "Ana", email: "ana@example.com" } }),
}));
// Os formulários falam com a API e têm os próprios testes de ponta a ponta.
vi.mock("./profile-form", () => ({ ProfileForm: () => null }));
vi.mock("./change-password-form", () => ({ ChangePasswordForm: () => null }));
vi.mock("./sessions-list", () => ({ SessionsList: () => null }));

beforeEach(() => localStorage.clear());

describe("background motion", () => {
  it("is on by default and remembers the choice in this browser", async () => {
    const user = userEvent.setup();
    render(<SettingsView />);
    const motion = within(screen.getByRole("group", { name: "Background motion" }));
    expect(motion.getByRole("button", { name: "On" })).toHaveAttribute("aria-pressed", "true");

    await user.click(motion.getByRole("button", { name: "Off" }));
    expect(motion.getByRole("button", { name: "Off" })).toHaveAttribute("aria-pressed", "true");
    expect(localStorage.getItem("dm-motion")).toBe("0");
  });

  it("says when the system already asks for less motion", () => {
    // tests/setup.ts responde que o sistema pede menos movimento.
    render(<SettingsView />);
    expect(screen.getByText(/Your system asks for less motion/)).toBeInTheDocument();
  });
});
