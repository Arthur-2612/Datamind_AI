import { act, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import {
  resetServerStatus,
  SLOW_AFTER_MS,
  useServerWaking,
  watchedFetch,
} from "@/services/server-status";

const fromApi = () => new Response("{}", { status: 200, headers: { "x-request-id": "abc" } });

/** Um servidor que responde depois de `ms`. */
function answerAfter(ms: number, response: () => Response = fromApi) {
  vi.stubGlobal(
    "fetch",
    vi.fn(() => new Promise((resolve) => setTimeout(() => resolve(response()), ms))),
  );
}

async function advance(ms: number) {
  await act(async () => void (await vi.advanceTimersByTimeAsync(ms)));
}

beforeEach(() => {
  vi.useFakeTimers();
  resetServerStatus();
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe("useServerWaking", () => {
  it("says the server is waking when the first answer takes long, until it arrives", async () => {
    answerAfter(60_000);
    const { result } = renderHook(() => useServerWaking());
    void watchedFetch("/api/v1/system/capabilities");

    await advance(SLOW_AFTER_MS - 1);
    expect(result.current).toBe(false);
    await advance(1);
    expect(result.current).toBe(true);
    await advance(60_000);
    expect(result.current).toBe(false);
  });

  it("ignores a slow request while the server is in use", async () => {
    answerAfter(0);
    const { result } = renderHook(() => useServerWaking());
    void watchedFetch("/api/v1/projects");
    await advance(1);

    answerAfter(30_000);
    void watchedFetch("/api/v1/reports/1.pdf");
    await advance(20_000);
    expect(result.current).toBe(false);
  });

  it("notices a server that slept while the page stayed open", async () => {
    answerAfter(0);
    const { result } = renderHook(() => useServerWaking());
    void watchedFetch("/api/v1/projects");
    await advance(20 * 60_000);

    answerAfter(60_000);
    void watchedFetch("/api/v1/projects");
    await advance(SLOW_AFTER_MS);
    expect(result.current).toBe(true);
  });

  it("tells the hosting service's error from an answer of the API", async () => {
    const { result } = renderHook(() => useServerWaking());

    answerAfter(0, () => new Response("Bad gateway", { status: 502 }));
    void watchedFetch("/api/v1/projects");
    await advance(1);
    expect(result.current).toBe(true);

    // A própria API também responde 503 (ex.: email não configurado): está acordada.
    answerAfter(0, () => new Response("{}", { status: 503, headers: { "x-request-id": "abc" } }));
    void watchedFetch("/api/v1/projects");
    await advance(1);
    expect(result.current).toBe(false);
  });
});
