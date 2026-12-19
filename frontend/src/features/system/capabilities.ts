"use client";

import { useQuery } from "@tanstack/react-query";

import { api, unwrap } from "@/services/api-client";
import type { components } from "@/types/api";

export type Capabilities = components["schemas"]["Capabilities"];

export const capabilitiesQueryKey = ["system", "capabilities"] as const;

export function useCapabilities() {
  return useQuery({
    queryKey: capabilitiesQueryKey,
    queryFn: async () => unwrap(await api.GET("/api/v1/system/capabilities")),
    staleTime: 5 * 60_000,
  });
}
