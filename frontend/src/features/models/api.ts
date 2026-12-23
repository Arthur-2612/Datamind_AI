"use client";

/**
 * Registro de modelos (ADR-0018): lista, detalhe, exclusão e previsões.
 *
 * As previsões não ficam guardadas no servidor: o resultado volta na resposta
 * e a tela mostra (ou baixa, no caso do lote).
 */
import { keepPreviousData, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";

import { api, unwrap } from "@/services/api-client";
import type { components, paths } from "@/types/api";
import type { MessageKey } from "@/i18n";

export type Model = components["schemas"]["ModelRead"];
export type ModelMetric = components["schemas"]["Metric"];
export type InputColumn = components["schemas"]["InputColumn"];
export type Prediction = components["schemas"]["PredictionResult"];
export type BatchPrediction = components["schemas"]["BatchPredictionResult"];
export type ModelFilters = NonNullable<paths["/api/v1/models"]["get"]["parameters"]["query"]>;
export type FormValue = string | number | boolean | null;

export const modelKeys = {
  all: ["models"] as const,
  list: (filters: ModelFilters) => ["models", "list", filters] as const,
  detail: (id: string) => ["models", "detail", id] as const,
};

export const PROBLEM_LABEL = {
  classification: "Classification",
  regression: "Regression",
} satisfies Record<Model["problem_type"], MessageKey>;

export function useModels(filters: ModelFilters) {
  return useQuery({
    queryKey: modelKeys.list(filters),
    queryFn: async () => unwrap(await api.GET("/api/v1/models", { params: { query: filters } })),
    placeholderData: keepPreviousData,
  });
}

export function useModel(modelId: string) {
  return useQuery({
    queryKey: modelKeys.detail(modelId),
    queryFn: async () =>
      unwrap(
        await api.GET("/api/v1/models/{model_id}", { params: { path: { model_id: modelId } } }),
      ),
  });
}

export function useDeleteModel() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (modelId: string) => {
      unwrap(
        await api.DELETE("/api/v1/models/{model_id}", {
          params: { path: { model_id: modelId } },
        }),
      );
    },
    onSuccess: () => queryClient.invalidateQueries({ queryKey: modelKeys.all }),
  });
}

export function usePredict(modelId: string) {
  return useMutation({
    mutationFn: async (values: Record<string, FormValue>) =>
      unwrap(
        await api.POST("/api/v1/models/{model_id}/predict", {
          params: { path: { model_id: modelId } },
          body: { values },
        }),
      ),
  });
}

export function usePredictFile(modelId: string) {
  return useMutation({
    mutationFn: async (file: File) =>
      unwrap(
        await api.POST("/api/v1/models/{model_id}/predict/batch", {
          params: { path: { model_id: modelId } },
          body: { file: file as unknown as string },
          // Envia como formulário com arquivo (multipart), não como JSON.
          bodySerializer: (body) => {
            const data = new FormData();
            data.append("file", body.file as unknown as Blob);
            return data;
          },
        }),
      ),
  });
}

/** Problemas por coluna que o servidor devolveu num 422 (``details.problems``). */
export function inputProblems(error: unknown): string[] {
  const details = (error as { details?: { problems?: unknown } } | null)?.details;
  const problems = details?.problems;
  return Array.isArray(problems) ? problems.map(String) : [];
}
