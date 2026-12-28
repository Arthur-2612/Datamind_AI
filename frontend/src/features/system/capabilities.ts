"use client";

import { useQuery } from "@tanstack/react-query";

import { useHydrated } from "@/hooks/use-hydrated";
import { ApiError, api, unwrap } from "@/services/api-client";
import type { components } from "@/types/api";

export type Capabilities = components["schemas"]["Capabilities"];

export const capabilitiesQueryKey = ["system", "capabilities"] as const;

const WAKING_RETRY_MS = 5_000;
const WAKING_RETRIES = 24; // dois minutos

/** A hospedagem respondeu no lugar da API, que ainda está acordando (ADR-0024). */
function stillWaking(error: unknown): boolean {
  return error instanceof ApiError && error.code === "http_error" && error.status > 501;
}

export function useCapabilities() {
  const hydrated = useHydrated();
  const query = useQuery({
    queryKey: capabilitiesQueryKey,
    queryFn: async () => unwrap(await api.GET("/api/v1/system/capabilities")),
    staleTime: 5 * 60_000,
    retry: (failures, error) => failures < (stillWaking(error) ? WAKING_RETRIES : 2),
    retryDelay: (failures, error) =>
      stillWaking(error) ? WAKING_RETRY_MS : Math.min(1_000 * 2 ** failures, 30_000),
  });
  // A faixa do alto da página pergunta cedo, e a resposta pode chegar antes de o
  // React ativar o resto. Até lá, repetimos o que o servidor desenhou: "não sei".
  if (hydrated) return query;
  const unknown = { data: undefined, error: null, status: "pending", isPending: true };
  return { ...query, ...unknown, isSuccess: false, isError: false } as typeof query;
}
