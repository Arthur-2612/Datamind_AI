"use client";

/**
 * Hooks de dados dos datasets e a função de upload.
 *
 * O processamento de um arquivo acontece em segundo plano no servidor. Por
 * isso, enquanto um dataset estiver "uploaded" ou "processing", as consultas
 * se repetem a cada poucos segundos (polling) até o status virar "ready" ou
 * "failed".
 */
import { keepPreviousData, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";

import {
  api,
  ApiError,
  CSRF_COOKIE,
  CSRF_HEADER,
  readCookie,
  refreshSession,
  unwrap,
} from "@/services/api-client";
import type { components } from "@/types/api";

export type Dataset = components["schemas"]["DatasetRead"];
export type DatasetDetail = components["schemas"]["DatasetDetail"];
export type DatasetProfile = components["schemas"]["DatasetProfile"];
export type ColumnProfile = components["schemas"]["ColumnProfile"];
export type QualityAlert = components["schemas"]["QualityAlert"];
export type DatasetPreview = components["schemas"]["DatasetPreview"];
export type OverviewStats = components["schemas"]["OverviewStats"];
export type DatasetVersion = components["schemas"]["DatasetVersionRead"];
export type DatasetVersionDetail = components["schemas"]["DatasetVersionDetail"];
export type CleaningOperation = components["schemas"]["VersionCreate"]["operations"][number];
export type CleaningRequest = components["schemas"]["VersionCreate"];

export const POLL_INTERVAL_MS = 2_000;

export const datasetKeys = {
  all: ["datasets"] as const,
  list: (projectId?: string) => ["datasets", "list", projectId ?? "all"] as const,
  detail: (id: string) => ["datasets", "detail", id] as const,
  preview: (id: string, offset: number, limit: number, version?: number) =>
    ["datasets", "preview", id, offset, limit, version ?? "current"] as const,
  versions: (id: string) => ["datasets", "versions", id] as const,
  version: (id: string, number: number) => ["datasets", "versions", id, number] as const,
  overview: ["overview"] as const,
};

export function isPending(dataset: Pick<Dataset, "status">): boolean {
  return dataset.status === "uploaded" || dataset.status === "processing";
}

/** Repete a consulta só enquanto algum dataset ainda estiver sendo processado. */
function pollWhilePending(items: readonly Pick<Dataset, "status">[] | undefined) {
  return items?.some(isPending) ? POLL_INTERVAL_MS : false;
}

/** Datasets de um projeto ou, sem projectId, de todos os projetos do usuário. */
export function useDatasets(projectId?: string) {
  return useQuery({
    queryKey: datasetKeys.list(projectId),
    queryFn: async () =>
      projectId
        ? unwrap(
            await api.GET("/api/v1/projects/{project_id}/datasets", {
              params: { path: { project_id: projectId } },
            }),
          )
        : unwrap(await api.GET("/api/v1/datasets")),
    refetchInterval: (query) => pollWhilePending(query.state.data),
  });
}

export function useDataset(datasetId: string) {
  return useQuery({
    queryKey: datasetKeys.detail(datasetId),
    queryFn: async () =>
      unwrap(
        await api.GET("/api/v1/datasets/{dataset_id}", {
          params: { path: { dataset_id: datasetId } },
        }),
      ),
    refetchInterval: (query) => pollWhilePending(query.state.data ? [query.state.data] : []),
  });
}

/** Linhas de uma versão; sem ``version``, da versão atual. */
export function useDatasetPreview(
  datasetId: string,
  offset: number,
  limit: number,
  enabled = true,
  version?: number,
) {
  return useQuery({
    queryKey: datasetKeys.preview(datasetId, offset, limit, version),
    queryFn: async () =>
      unwrap(
        await api.GET("/api/v1/datasets/{dataset_id}/preview", {
          params: {
            path: { dataset_id: datasetId },
            query: version ? { offset, limit, version } : { offset, limit },
          },
        }),
      ),
    enabled,
    // Ao trocar de página, a tabela anterior fica na tela até a nova chegar.
    placeholderData: keepPreviousData,
  });
}

// --- Versões e limpeza (ADR-0020) ------------------------------------------

/** A versão atual: a de maior número que está pronta (a lista vem da mais nova). */
export function currentVersion(versions: readonly DatasetVersion[]): DatasetVersion | undefined {
  return versions.find((version) => version.status === "ready");
}

/**
 * Versões do dataset. Enquanto uma limpeza roda, a lista se repete. Quando a
 * versão atual muda, o dataset e as linhas são recarregados.
 *
 * Comparamos a versão atual, e não "deixou de estar processing": uma limpeza
 * pequena pode terminar antes da primeira consulta, e aí nunca veríamos o
 * status "processing".
 */
export function useDatasetVersions(datasetId: string, enabled = true) {
  const queryClient = useQueryClient();
  return useQuery({
    queryKey: datasetKeys.versions(datasetId),
    queryFn: async () => {
      const previous = queryClient.getQueryData<DatasetVersion[]>(datasetKeys.versions(datasetId));
      const versions = unwrap(
        await api.GET("/api/v1/datasets/{dataset_id}/versions", {
          params: { path: { dataset_id: datasetId } },
        }),
      );
      const before = previous ? currentVersion(previous)?.id : undefined;
      if (before !== undefined && before !== currentVersion(versions)?.id) {
        void queryClient.invalidateQueries({ queryKey: datasetKeys.detail(datasetId) });
        void queryClient.invalidateQueries({ queryKey: ["datasets", "preview", datasetId] });
        void queryClient.invalidateQueries({ queryKey: ["datasets", "list"] });
      }
      return versions;
    },
    enabled,
    refetchInterval: (query) =>
      query.state.data?.some((v) => v.status === "processing") ? POLL_INTERVAL_MS : false,
  });
}

/** Uma versão com o perfil; ``number`` null não consulta nada. */
export function useDatasetVersion(datasetId: string, number: number | null) {
  return useQuery({
    queryKey: datasetKeys.version(datasetId, number ?? 0),
    queryFn: async () =>
      unwrap(
        await api.GET("/api/v1/datasets/{dataset_id}/versions/{number}", {
          params: { path: { dataset_id: datasetId, number: number ?? 0 } },
        }),
      ),
    enabled: number !== null,
  });
}

export function useCleanDataset(datasetId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (body: CleaningRequest) =>
      unwrap(
        await api.POST("/api/v1/datasets/{dataset_id}/versions", {
          params: { path: { dataset_id: datasetId } },
          body,
        }),
      ),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: datasetKeys.versions(datasetId) }),
  });
}

export function useOverview() {
  return useQuery({
    queryKey: datasetKeys.overview,
    queryFn: async () => unwrap(await api.GET("/api/v1/overview")),
    refetchInterval: (query) => pollWhilePending(query.state.data?.recent_datasets),
  });
}

export function useDeleteDataset() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (datasetId: string) => {
      unwrap(
        await api.DELETE("/api/v1/datasets/{dataset_id}", {
          params: { path: { dataset_id: datasetId } },
        }),
      );
    },
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: datasetKeys.all });
      await queryClient.invalidateQueries({ queryKey: datasetKeys.overview });
    },
  });
}

// --- Upload -----------------------------------------------------------------

interface UploadOptions {
  /** Recebe a fração enviada, de 0 a 1. */
  onProgress?: (fraction: number) => void;
  signal?: AbortSignal;
}

/** Erro lançado quando o usuário cancela o envio. */
export class UploadCancelledError extends Error {
  constructor() {
    super("The upload was cancelled.");
    this.name = "UploadCancelledError";
  }
}

/**
 * Envia um arquivo com XMLHttpRequest em vez de fetch, porque só o XHR informa
 * o progresso do envio (quantos bytes já subiram) para a barra de progresso.
 */
function sendFile(projectId: string, file: File, options: UploadOptions): Promise<XMLHttpRequest> {
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open("POST", `/api/v1/projects/${encodeURIComponent(projectId)}/datasets`);
    xhr.withCredentials = true;
    // Mesma proteção CSRF do restante do app: o cookie legível vai no cabeçalho.
    const csrf = readCookie(CSRF_COOKIE);
    if (csrf) xhr.setRequestHeader(CSRF_HEADER, csrf);

    xhr.upload.onprogress = (event) => {
      if (event.lengthComputable) options.onProgress?.(event.loaded / event.total);
    };
    xhr.onload = () => resolve(xhr);
    xhr.onerror = () => reject(new TypeError("Network error during upload."));
    xhr.onabort = () => reject(new UploadCancelledError());
    options.signal?.addEventListener("abort", () => xhr.abort(), { once: true });

    const body = new FormData();
    body.append("file", file);
    xhr.send(body);
  });
}

function toApiError(xhr: XMLHttpRequest): ApiError {
  let envelope: { error?: { code?: string; message?: string; details?: Record<string, unknown> } } =
    {};
  try {
    envelope = JSON.parse(xhr.responseText) as typeof envelope;
  } catch {
    // Resposta sem JSON (ex.: proxy fora do ar); usamos a mensagem genérica.
  }
  return new ApiError(
    xhr.status,
    envelope.error?.code ?? "http_error",
    envelope.error?.message ?? `Upload failed with status ${xhr.status}.`,
    envelope.error?.details ?? {},
    xhr.getResponseHeader("x-request-id"),
  );
}

export async function uploadDataset(
  projectId: string,
  file: File,
  options: UploadOptions = {},
): Promise<Dataset> {
  let xhr = await sendFile(projectId, file, options);
  // Se o token de acesso expirou, renova a sessão uma vez e tenta de novo.
  if (xhr.status === 401 && (await refreshSession())) {
    options.onProgress?.(0);
    xhr = await sendFile(projectId, file, options);
  }
  if (xhr.status < 200 || xhr.status >= 300) throw toApiError(xhr);
  return JSON.parse(xhr.responseText) as Dataset;
}

export function useUploadDataset(projectId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ file, ...options }: UploadOptions & { file: File }) =>
      uploadDataset(projectId, file, options),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: datasetKeys.all });
      await queryClient.invalidateQueries({ queryKey: datasetKeys.overview });
    },
  });
}
