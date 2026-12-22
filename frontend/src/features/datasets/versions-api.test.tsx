import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { renderHook, waitFor } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import { datasetKeys, useDatasetVersions, type DatasetVersion } from "./api";

const get = vi.fn();
vi.mock("@/services/api-client", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/services/api-client")>()),
  api: { GET: (...args: unknown[]) => get(...args) },
}));

function version(number: number, status: DatasetVersion["status"] = "ready"): DatasetVersion {
  return {
    id: `v${number}`,
    version_number: number,
    status,
    error_message: null,
    row_count: 3,
    column_count: 2,
    base_version: number === 1 ? null : 1,
    operations: [],
    results: [],
    created_at: "2026-12-22T10:00:00Z",
  };
}

function reply(data: DatasetVersion[]) {
  return { data, response: new Response(null, { status: 200 }) };
}

describe("useDatasetVersions", () => {
  // Uma limpeza pequena termina antes da primeira consulta: a lista vai direto
  // de [v1] para [v2 pronta, v1] sem nunca mostrar "processing".
  it("reloads the dataset when the current version changes, even without seeing processing", async () => {
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    const invalidate = vi.spyOn(client, "invalidateQueries");
    const wrapper = ({ children }: { children: React.ReactNode }) => (
      <QueryClientProvider client={client}>{children}</QueryClientProvider>
    );

    get.mockResolvedValueOnce(reply([version(1)]));
    const { result } = renderHook(() => useDatasetVersions("d1"), { wrapper });
    await waitFor(() => expect(result.current.data).toHaveLength(1));
    expect(invalidate).not.toHaveBeenCalled();

    get.mockResolvedValueOnce(reply([version(2), version(1)]));
    await client.refetchQueries({ queryKey: datasetKeys.versions("d1") });
    expect(invalidate).toHaveBeenCalledWith({ queryKey: datasetKeys.detail("d1") });
  });

  it("does not reload while the new version is still running", async () => {
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    const invalidate = vi.spyOn(client, "invalidateQueries");
    const wrapper = ({ children }: { children: React.ReactNode }) => (
      <QueryClientProvider client={client}>{children}</QueryClientProvider>
    );

    get.mockResolvedValueOnce(reply([version(1)]));
    const { result } = renderHook(() => useDatasetVersions("d1"), { wrapper });
    await waitFor(() => expect(result.current.data).toHaveLength(1));

    get.mockResolvedValueOnce(reply([version(2, "processing"), version(1)]));
    await client.refetchQueries({ queryKey: datasetKeys.versions("d1") });
    expect(invalidate).not.toHaveBeenCalled();
  });
});
