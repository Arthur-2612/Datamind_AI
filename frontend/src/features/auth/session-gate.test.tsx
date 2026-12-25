import { act, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { SessionGate } from "@/features/auth/components/session-gate";
import { INTRO_MS } from "@/features/auth/components/workspace-loading";

const replace = vi.fn();
vi.mock("next/navigation", () => ({
  usePathname: () => "/overview",
  useRouter: () => ({ replace }),
}));

type Me = { isSuccess: boolean; isError: boolean; data?: object; error?: Error };
let me: Me;
vi.mock("@/features/auth/api", () => ({
  useCurrentUser: () => me,
  useLogout: () => ({ isPending: false }),
  isUnauthenticated: (error: Error) => error.message === "signed out",
}));

const USER = { name: "Ana Exemplo", email: "ana@example.com" };

/** Responde às media queries: `true` é uma pessoa que pediu menos movimento. */
function prefersReducedMotion(reduced: boolean) {
  vi.stubGlobal("matchMedia", (media: string) => ({
    matches: media.includes("prefers-reduced-motion") && reduced,
    media,
    addEventListener: () => {},
    removeEventListener: () => {},
  }));
}

beforeEach(() => {
  vi.useFakeTimers();
  replace.mockClear();
  localStorage.clear();
  prefersReducedMotion(false);
  me = { isSuccess: true, isError: false, data: USER };
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

const loading = () => screen.queryByText("Loading your workspace");
const gate = () => render(<SessionGate>page content</SessionGate>);

describe("SessionGate", () => {
  it("shows the opening for its minimum time, with the page already mounted under it", () => {
    gate();
    expect(loading()).toBeInTheDocument();
    expect(screen.getByText("page content")).not.toBeVisible();
    act(() => void vi.advanceTimersByTime(INTRO_MS));
    expect(loading()).not.toBeInTheDocument();
    expect(screen.getByText("page content")).toBeVisible();
  });

  it.each([
    ["a click", () => fireEvent.pointerDown(window)],
    ["a key", () => fireEvent.keyDown(window, { key: "Enter" })],
  ])("lets %s skip the opening", (_name, action) => {
    gate();
    action();
    expect(loading()).not.toBeInTheDocument();
  });

  it("does not make anyone who prefers less motion wait", () => {
    prefersReducedMotion(true);
    gate();
    expect(loading()).not.toBeInTheDocument();
  });

  it("respects the background motion setting too", () => {
    localStorage.setItem("dm-motion", "0");
    gate();
    expect(loading()).not.toBeInTheDocument();
  });

  it("keeps loading while the account has not arrived, however long it takes", () => {
    me = { isSuccess: false, isError: false };
    gate();
    act(() => void vi.advanceTimersByTime(INTRO_MS * 3));
    expect(loading()).toBeInTheDocument();
    expect(screen.queryByText("page content")).not.toBeInTheDocument();
  });

  it("sends an ended session to the login page", () => {
    me = { isSuccess: false, isError: true, error: new Error("signed out") };
    gate();
    expect(replace).toHaveBeenCalledWith("/login?next=%2Foverview&reason=session_expired");
  });
});
