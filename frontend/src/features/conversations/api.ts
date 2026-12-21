"use client";

/**
 * Hooks de dados das conversas do workspace (ADR-0017).
 *
 * Cada mensagem enviada inicia uma análise no servidor; a "resposta" da
 * conversa é essa análise, acompanhada pelos hooks de analyses/api.ts.
 */
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";

import { analysisKeys } from "@/features/analyses/api";
import { api, unwrap } from "@/services/api-client";
import type { components } from "@/types/api";

export type Conversation = components["schemas"]["ConversationRead"];
export type ConversationDetail = components["schemas"]["ConversationDetail"];
export type Message = components["schemas"]["MessageRead"];
export type MessageInput = components["schemas"]["MessageCreate"];

export const MESSAGE_MAX_LENGTH = 1000;

export const conversationKeys = {
  list: (projectId: string) => ["conversations", "list", projectId] as const,
  detail: (id: string) => ["conversations", "detail", id] as const,
};

/** Conversas do projeto, da mais recente para a mais antiga. */
export function useConversations(projectId: string) {
  return useQuery({
    queryKey: conversationKeys.list(projectId),
    queryFn: async () =>
      unwrap(
        await api.GET("/api/v1/projects/{project_id}/conversations", {
          params: { path: { project_id: projectId } },
        }),
      ),
  });
}

/** Uma conversa com as mensagens. ``null`` não busca nada (nenhuma escolhida). */
export function useConversation(conversationId: string | null) {
  return useQuery({
    queryKey: conversationKeys.detail(conversationId ?? "none"),
    enabled: conversationId !== null,
    queryFn: async () =>
      unwrap(
        await api.GET("/api/v1/conversations/{conversation_id}", {
          params: { path: { conversation_id: conversationId ?? "" } },
        }),
      ),
  });
}

export function useCreateConversation(projectId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async () =>
      unwrap(
        await api.POST("/api/v1/projects/{project_id}/conversations", {
          params: { path: { project_id: projectId } },
        }),
      ),
    onSuccess: (conversation) => {
      // A conversa nova já vem completa: guardamos no cache para não buscar de novo.
      queryClient.setQueryData(conversationKeys.detail(conversation.id), conversation);
      return queryClient.invalidateQueries({ queryKey: conversationKeys.list(projectId) });
    },
  });
}

export function useSendMessage(projectId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({ conversationId, body }: { conversationId: string; body: MessageInput }) =>
      unwrap(
        await api.POST("/api/v1/conversations/{conversation_id}/messages", {
          params: { path: { conversation_id: conversationId } },
          body,
        }),
      ),
    onSuccess: (_message, { conversationId }) =>
      Promise.all([
        queryClient.invalidateQueries({ queryKey: conversationKeys.detail(conversationId) }),
        // O título e a ordem da lista mudam depois da mensagem.
        queryClient.invalidateQueries({ queryKey: conversationKeys.list(projectId) }),
        queryClient.invalidateQueries({ queryKey: analysisKeys.all }),
      ]),
  });
}
