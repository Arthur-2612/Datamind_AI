"use client";

/**
 * Hooks de dados dos projetos.
 *
 * Cada hook embrulha uma chamada da API com o TanStack Query, que guarda a
 * resposta em cache (memória) e cuida de "carregando", "erro" e "recarregar".
 * As chaves (projectKeys) identificam cada pedaço do cache: depois de criar ou
 * apagar um projeto, invalidamos a chave para a lista ser buscada de novo.
 */
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";

import { api, unwrap } from "@/services/api-client";
import type { components } from "@/types/api";

export type Project = components["schemas"]["ProjectRead"];
export type ProjectInput = components["schemas"]["ProjectCreate"];

export const projectKeys = {
  all: ["projects"] as const,
  detail: (id: string) => ["projects", id] as const,
};

export function useProjects() {
  return useQuery({
    queryKey: projectKeys.all,
    queryFn: async () => unwrap(await api.GET("/api/v1/projects")),
  });
}

export function useProject(projectId: string) {
  return useQuery({
    queryKey: projectKeys.detail(projectId),
    queryFn: async () =>
      unwrap(
        await api.GET("/api/v1/projects/{project_id}", {
          params: { path: { project_id: projectId } },
        }),
      ),
  });
}

export function useCreateProject() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (body: ProjectInput) => unwrap(await api.POST("/api/v1/projects", { body })),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: projectKeys.all }),
  });
}

export function useUpdateProject(projectId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (body: ProjectInput) =>
      unwrap(
        await api.PATCH("/api/v1/projects/{project_id}", {
          params: { path: { project_id: projectId } },
          body,
        }),
      ),
    onSuccess: (project) => {
      queryClient.setQueryData(projectKeys.detail(projectId), project);
      return queryClient.invalidateQueries({ queryKey: projectKeys.all });
    },
  });
}

export function useDeleteProject() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (projectId: string) => {
      unwrap(
        await api.DELETE("/api/v1/projects/{project_id}", {
          params: { path: { project_id: projectId } },
        }),
      );
    },
    // Os datasets do projeto também somem das listas e da visão geral.
    onSuccess: () => queryClient.invalidateQueries(),
  });
}
