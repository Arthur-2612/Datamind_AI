import { QueryClientProvider } from "@tanstack/react-query";
import { act, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { capabilitiesQueryKey } from "@/features/system/capabilities";
import { ServerNotice } from "@/features/system/server-notice";
import { createQueryClient } from "@/lib/query-client";
import { resetServerStatus, SLOW_AFTER_MS, watchedFetch } from "@/services/server-status";

const DEMO_WITH_AI =
  "Demo: use made-up data only. It may be deleted, and Google may read what the AI receives.";
const WAKING = "Waking up the server. This takes about a minute.";

function show(capabilities?: { demo: boolean; llm_configured: boolean }) {
  const queryClient = createQueryClient();
  if (capabilities) queryClient.setQueryData(capabilitiesQueryKey, capabilities);
  render(
    <QueryClientProvider client={queryClient}>
      <ServerNotice />
    </QueryClientProvider>,
  );
  return queryClient;
}

/** Um servidor que só responde depois de um minuto. */
async function sleepingServer() {
  const fetch = () =>
    new Promise((resolve) => setTimeout(() => resolve(new Response("{}")), 60_000));
  vi.stubGlobal("fetch", vi.fn(fetch));
  void watchedFetch("/api/v1/projects");
  await act(async () => void (await vi.advanceTimersByTimeAsync(SLOW_AFTER_MS)));
}

beforeEach(() => {
  vi.useFakeTimers();
  resetServerStatus();
  vi.stubGlobal(
    "fetch",
    vi.fn(() => new Promise(() => {})),
  );
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe("ServerNotice", () => {
  it("warns about made-up data in a demo", () => {
    show({ demo: true, llm_configured: true });
    expect(screen.getByRole("status")).toHaveTextContent(DEMO_WITH_AI);
  });

  it("only mentions Google when the AI is on", () => {
    show({ demo: true, llm_configured: false });
    expect(screen.getByRole("status")).toHaveTextContent(
      "Demo: use made-up data only. It may be deleted.",
    );
    expect(screen.queryByText(/Google/)).not.toBeInTheDocument();
  });

  it("shows nothing in a regular installation, even when a request is slow", async () => {
    show({ demo: false, llm_configured: true });
    await sleepingServer();
    expect(screen.queryByRole("status")).not.toBeInTheDocument();
  });

  it("explains the wait before knowing anything about the server", async () => {
    show();
    expect(screen.queryByRole("status")).not.toBeInTheDocument();
    await sleepingServer();
    expect(screen.getByRole("status")).toHaveTextContent(WAKING);
  });

  it("goes back to the demo warning and retries what failed once the server answers", async () => {
    const queryClient = show({ demo: true, llm_configured: true });
    const load = vi.fn().mockRejectedValueOnce({ status: 400 }).mockResolvedValue("ok");
    await queryClient.prefetchQuery({ queryKey: ["projects"], queryFn: load });

    await sleepingServer();
    expect(screen.getByRole("status")).toHaveTextContent(WAKING);
    expect(load).toHaveBeenCalledTimes(1);

    await act(async () => void (await vi.advanceTimersByTimeAsync(60_000)));
    expect(screen.getByRole("status")).toHaveTextContent(DEMO_WITH_AI);
    expect(load).toHaveBeenCalledTimes(2);
  });
});
