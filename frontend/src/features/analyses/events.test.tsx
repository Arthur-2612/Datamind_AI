import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { api } from "@/services/api-client";

import { analysisKeys } from "./api";
import { mergeEvents, useAnalysisEvents, type AnalysisEvent } from "./events";

vi.mock("@/services/api-client", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/services/api-client")>()),
  api: { GET: vi.fn() },
}));

/** Um EventSource de mentira: o teste decide quando abrir, enviar e falhar. */
class FakeEventSource {
  static CONNECTING = 0;
  static OPEN = 1;
  static CLOSED = 2;
  static instances: FakeEventSource[] = [];

  readyState = FakeEventSource.CONNECTING;
  onopen: (() => void) | null = null;
  onerror: (() => void) | null = null;
  listeners = new Map<string, (message: MessageEvent<string>) => void>();
  closed = false;

  constructor(public url: string) {
    FakeEventSource.instances.push(this);
  }
  addEventListener(type: string, listener: (message: MessageEvent<string>) => void) {
    this.listeners.set(type, listener);
  }
  close() {
    this.closed = true;
    this.readyState = FakeEventSource.CLOSED;
  }
  open() {
    this.readyState = FakeEventSource.OPEN;
    this.onopen?.();
  }
  send(event: AnalysisEvent) {
    this.listeners.get(event.event_type)?.({ data: JSON.stringify(event) } as MessageEvent<string>);
  }
  fail(readyState: number) {
    this.readyState = readyState;
    this.onerror?.();
  }
}

function event(sequence: number, event_type: string): AnalysisEvent {
  return { sequence, event_type, task_key: null, payload: {}, created_at: "2026-12-21T10:00:00Z" };
}

function setup() {
  const client = new QueryClient();
  const invalidate = vi.spyOn(client, "invalidateQueries");
  const wrapper = ({ children }: { children: React.ReactNode }) => (
    <QueryClientProvider client={client}>{children}</QueryClientProvider>
  );
  const hook = renderHook(() => useAnalysisEvents("a1"), { wrapper });
  return { client, invalidate, hook, source: FakeEventSource.instances.at(-1)! };
}

beforeEach(() => {
  FakeEventSource.instances = [];
  vi.stubGlobal("EventSource", FakeEventSource);
});
afterEach(() => vi.unstubAllGlobals());

describe("mergeEvents", () => {
  it("keeps one copy of each event, in order", () => {
    const merged = mergeEvents([event(2, "b"), event(1, "a")], [event(3, "c"), event(2, "b")]);
    expect(merged.map((e) => e.sequence)).toEqual([1, 2, 3]);
  });
});

describe("useAnalysisEvents", () => {
  it("collects events, refreshes the analysis and closes at the end", () => {
    const { invalidate, hook, source } = setup();
    expect(source.url).toBe("/api/v1/analyses/a1/events");
    expect(hook.result.current.state).toBe("connecting");

    act(() => source.open());
    expect(hook.result.current.state).toBe("live");

    act(() => source.send(event(1, "analysis.planning")));
    act(() => source.send(event(2, "analysis.completed")));
    expect(hook.result.current.events.map((e) => e.sequence)).toEqual([1, 2]);
    expect(invalidate).toHaveBeenCalledWith({ queryKey: analysisKeys.detail("a1") });
    expect(hook.result.current.state).toBe("closed");
    expect(source.closed).toBe(true);
  });

  it("lets the browser reconnect while the analysis runs", () => {
    const { client, hook, source } = setup();
    client.setQueryData(analysisKeys.detail("a1"), { status: "running" });
    act(() => source.fail(FakeEventSource.CONNECTING));
    expect(hook.result.current.state).toBe("connecting");
    expect(source.closed).toBe(false);
  });

  it("stops reconnecting once the analysis has finished", () => {
    const { client, hook, source } = setup();
    client.setQueryData(analysisKeys.detail("a1"), { status: "completed" });
    act(() => source.fail(FakeEventSource.CONNECTING));
    expect(hook.result.current.state).toBe("closed");
    expect(source.closed).toBe(true);
  });

  it("checks access once when refused, then falls back to polling", async () => {
    // A consulta passa pelo cliente da API, que renova a sessão só se o
    // servidor disser que o token expirou.
    vi.mocked(api.GET).mockResolvedValue({
      response: new Response(null, { status: 200 }),
    } as never);
    const { hook, source } = setup();
    await act(async () => source.fail(FakeEventSource.CLOSED));
    expect(api.GET).toHaveBeenCalledTimes(1);
    expect(FakeEventSource.instances).toHaveLength(2);

    const retry = FakeEventSource.instances[1]!;
    await act(async () => retry.fail(FakeEventSource.CLOSED));
    expect(hook.result.current.state).toBe("fallback");
    expect(FakeEventSource.instances).toHaveLength(2);
  });

  it("falls back without reconnecting when the check fails", async () => {
    // Ex.: a página está recarregando e a consulta foi interrompida.
    vi.mocked(api.GET).mockRejectedValue(new TypeError("Failed to fetch"));
    const { hook, source } = setup();
    await act(async () => source.fail(FakeEventSource.CLOSED));
    expect(hook.result.current.state).toBe("fallback");
    expect(FakeEventSource.instances).toHaveLength(1);
  });
});
