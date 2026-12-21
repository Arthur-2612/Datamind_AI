"use client";

/**
 * Hooks de dados das análises.
 *
 * Uma análise roda em segundo plano no servidor, tarefa por tarefa. Enquanto
 * ela estiver "queued", "planning" ou "running", as consultas se repetem a cada
 * poucos segundos (polling) para a tela mostrar o progresso sem recarregar.
 * Na página da análise, os eventos ao vivo (events.ts) substituem o polling
 * enquanto a conexão funciona.
 */
import { keepPreviousData, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";

import { api, unwrap } from "@/services/api-client";
import type { components, paths } from "@/types/api";

export type Analysis = components["schemas"]["AnalysisRead"];
export type AnalysisDetail = components["schemas"]["AnalysisDetail"];
export type AnalysisType = components["schemas"]["AnalysisType"];
export type AnalysisStatus = components["schemas"]["AnalysisStatus"];
export type AnalysisTask = components["schemas"]["TaskRead"];
export type TaskStatus = components["schemas"]["TaskStatus"];
export type ToolResult = components["schemas"]["ToolResult"];
export type ResultValue = components["schemas"]["Fact"]["value"];
export type Chart = components["schemas"]["Chart"];

export const POLL_INTERVAL_MS = 2_000;

export const analysisKeys = {
  all: ["analyses"] as const,
  list: (datasetId?: string) => ["analyses", "list", datasetId ?? "all"] as const,
  detail: (id: string) => ["analyses", "detail", id] as const,
};

/** Status em que a análise ainda não terminou (mesma lista do backend). */
export function isActive(analysis: Pick<Analysis, "status">): boolean {
  return (
    analysis.status === "queued" || analysis.status === "planning" || analysis.status === "running"
  );
}

function pollWhileActive(items: readonly Pick<Analysis, "status">[] | undefined) {
  return items?.some(isActive) ? POLL_INTERVAL_MS : false;
}

/** Análises de um dataset ou, sem datasetId, as mais recentes de todos. */
export function useAnalyses(datasetId?: string) {
  return useQuery({
    queryKey: analysisKeys.list(datasetId),
    queryFn: async () =>
      datasetId
        ? unwrap(
            await api.GET("/api/v1/datasets/{dataset_id}/analyses", {
              params: { path: { dataset_id: datasetId } },
            }),
          )
        : unwrap(await api.GET("/api/v1/analyses")),
    refetchInterval: (query) => pollWhileActive(query.state.data),
  });
}

export type AnalysisFilters = NonNullable<
  NonNullable<paths["/api/v1/analyses"]["get"]["parameters"]["query"]>
>;

/** Histórico com filtros; ``limit`` cresce com "Show more". */
export function useAnalysisHistory(filters: AnalysisFilters) {
  return useQuery({
    queryKey: ["analyses", "list", "history", filters] as const,
    queryFn: async () => unwrap(await api.GET("/api/v1/analyses", { params: { query: filters } })),
    // Mantém a lista anterior na tela enquanto a próxima página chega.
    placeholderData: keepPreviousData,
    refetchInterval: (query) => pollWhileActive(query.state.data),
  });
}

/** ``poll: false`` desliga o polling (quando os eventos ao vivo já avisam). */
export function useAnalysis(analysisId: string, { poll = true }: { poll?: boolean } = {}) {
  const queryClient = useQueryClient();
  return useQuery({
    queryKey: analysisKeys.detail(analysisId),
    queryFn: async () => {
      const analysis = unwrap(
        await api.GET("/api/v1/analyses/{analysis_id}", {
          params: { path: { analysis_id: analysisId } },
        }),
      );
      // Quando a análise termina, as listas guardadas em cache ficaram velhas
      // (ainda dizem "Running"); pedimos para buscá-las de novo.
      if (!isActive(analysis)) {
        void queryClient.invalidateQueries({ queryKey: ["analyses", "list"] });
      }
      return analysis;
    },
    refetchInterval: (query) =>
      poll ? pollWhileActive(query.state.data ? [query.state.data] : []) : false,
  });
}

export function useStartAnalysis(datasetId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (body: components["schemas"]["AnalysisCreate"]) =>
      unwrap(
        await api.POST("/api/v1/datasets/{dataset_id}/analyses", {
          params: { path: { dataset_id: datasetId } },
          body,
        }),
      ),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: analysisKeys.all }),
  });
}

export function useCancelAnalysis(analysisId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async () =>
      unwrap(
        await api.POST("/api/v1/analyses/{analysis_id}/cancel", {
          params: { path: { analysis_id: analysisId } },
        }),
      ),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: analysisKeys.all }),
  });
}
