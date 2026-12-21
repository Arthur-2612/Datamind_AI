"use client";

/** Hook do monitoramento dos agentes (números calculados pelo servidor). */
import { useQuery } from "@tanstack/react-query";

import { api, unwrap } from "@/services/api-client";
import type { components } from "@/types/api";

export type AgentStats = components["schemas"]["AgentStats"];

export function useAgentStats() {
  return useQuery({
    queryKey: ["agents", "stats"],
    queryFn: async () => unwrap(await api.GET("/api/v1/agents")),
  });
}
