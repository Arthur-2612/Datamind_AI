"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";

import { api, ApiError, unwrap } from "@/services/api-client";
import type { components } from "@/types/api";

export type User = components["schemas"]["UserRead"];
export type UserSession = components["schemas"]["SessionRead"];

export const authKeys = {
  me: ["auth", "me"] as const,
  sessions: ["auth", "sessions"] as const,
};

export function isUnauthenticated(error: unknown): boolean {
  return error instanceof ApiError && error.status === 401;
}

export function useCurrentUser() {
  return useQuery({
    queryKey: authKeys.me,
    queryFn: async () => unwrap(await api.GET("/api/v1/auth/me")),
    staleTime: 60_000,
  });
}

export function useLogin() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (body: components["schemas"]["LoginRequest"]) =>
      unwrap(await api.POST("/api/v1/auth/login", { body })),
    onSuccess: (user) => {
      queryClient.clear();
      queryClient.setQueryData(authKeys.me, user);
    },
  });
}

export function useRegister() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (body: components["schemas"]["RegisterRequest"]) =>
      unwrap(await api.POST("/api/v1/auth/register", { body })),
    onSuccess: (user) => {
      queryClient.clear();
      queryClient.setQueryData(authKeys.me, user);
    },
  });
}

export function useLogout() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async () => {
      const result = await api.POST("/api/v1/auth/logout");
      // An already-expired session is still a successful sign-out from the user's view.
      if (result.response.status !== 401) unwrap(result);
    },
    // Drop every cached resource so nothing from this account survives in memory.
    onSettled: () => queryClient.clear(),
  });
}

export function useForgotPassword() {
  return useMutation({
    mutationFn: async (body: components["schemas"]["ForgotPasswordRequest"]) => {
      unwrap(await api.POST("/api/v1/auth/password/forgot", { body }));
    },
  });
}

export function useResetPassword() {
  return useMutation({
    mutationFn: async (body: components["schemas"]["ResetPasswordRequest"]) => {
      unwrap(await api.POST("/api/v1/auth/password/reset", { body }));
    },
  });
}

export function useSessions() {
  return useQuery({
    queryKey: authKeys.sessions,
    queryFn: async () => unwrap(await api.GET("/api/v1/auth/sessions")),
  });
}

export function useRevokeSession() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (sessionId: string) => {
      unwrap(
        await api.DELETE("/api/v1/auth/sessions/{session_id}", {
          params: { path: { session_id: sessionId } },
        }),
      );
    },
    onSuccess: () => queryClient.invalidateQueries({ queryKey: authKeys.sessions }),
  });
}

export function useUpdateProfile() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (body: components["schemas"]["UpdateProfileRequest"]) =>
      unwrap(await api.PATCH("/api/v1/users/me", { body })),
    onSuccess: (user) => queryClient.setQueryData(authKeys.me, user),
  });
}

export function useChangePassword() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (body: components["schemas"]["ChangePasswordRequest"]) => {
      unwrap(await api.POST("/api/v1/users/me/password", { body }));
    },
    // Other sessions were revoked server-side.
    onSuccess: () => queryClient.invalidateQueries({ queryKey: authKeys.sessions }),
  });
}
