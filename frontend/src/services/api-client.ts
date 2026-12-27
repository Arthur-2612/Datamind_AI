/**
 * Typed HTTP client for the DataMind API.
 *
 * - Requests go to the same origin (/api/v1/...); Next.js rewrites them to the backend.
 * - Auth uses httpOnly cookies; this module never sees tokens.
 * - Mutating requests echo the readable CSRF cookie in the X-CSRF-Token header.
 * - A 401 caused by an expired access token triggers one shared refresh, then the
 *   original request is retried once.
 */
import createClient from "openapi-fetch";

import { watchedFetch } from "@/services/server-status";
import type { paths } from "@/types/api";

export const CSRF_COOKIE = "dm_csrf";
export const CSRF_HEADER = "X-CSRF-Token";
const REFRESH_PATH = "/api/v1/auth/refresh";
const SAFE_METHODS = new Set(["GET", "HEAD", "OPTIONS"]);
const REFRESHABLE_CODES = new Set(["not_authenticated", "invalid_token"]);
// Endpoints whose 401 is about the credentials sent, never about an expired session.
const NO_REFRESH_PATHS = new Set([
  "/api/v1/auth/login",
  "/api/v1/auth/register",
  "/api/v1/auth/refresh",
  "/api/v1/auth/logout",
  "/api/v1/auth/password/forgot",
  "/api/v1/auth/password/reset",
]);

export interface FieldError {
  field: string;
  message: string;
  code: string;
}

export class ApiError extends Error {
  readonly status: number;
  readonly code: string;
  readonly details: Record<string, unknown>;
  readonly requestId: string | null;

  constructor(
    status: number,
    code: string,
    message: string,
    details: Record<string, unknown> = {},
    requestId: string | null = null,
  ) {
    super(message);
    this.name = "ApiError";
    this.status = status;
    this.code = code;
    this.details = details;
    this.requestId = requestId;
  }

  get fieldErrors(): FieldError[] {
    const fields = this.details["fields"];
    return Array.isArray(fields) ? (fields as FieldError[]) : [];
  }
}

export function readCookie(name: string): string | null {
  if (typeof document === "undefined") return null;
  const prefix = `${name}=`;
  for (const part of document.cookie.split(";")) {
    const trimmed = part.trim();
    if (trimmed.startsWith(prefix)) return decodeURIComponent(trimmed.slice(prefix.length));
  }
  return null;
}

function withCsrf(request: Request): Request {
  if (SAFE_METHODS.has(request.method)) return request;
  const token = readCookie(CSRF_COOKIE);
  if (!token) return request;
  const headers = new Headers(request.headers);
  headers.set(CSRF_HEADER, token);
  return new Request(request, { headers });
}

async function errorCode(response: Response): Promise<string | null> {
  try {
    const body = (await response.clone().json()) as { error?: { code?: string } };
    return body.error?.code ?? null;
  } catch {
    return null;
  }
}

let refreshInFlight: Promise<boolean> | null = null;

/** Refresh the session once, sharing the result between concurrent callers. */
export function refreshSession(
  baseFetch: typeof fetch = fetch,
  origin: string = window.location.origin,
): Promise<boolean> {
  refreshInFlight ??= (async () => {
    try {
      const request = withCsrf(
        new Request(new URL(REFRESH_PATH, origin), { method: "POST", credentials: "same-origin" }),
      );
      const response = await baseFetch(request);
      // 409 means another tab refreshed first; its new cookies are already set.
      return response.ok || response.status === 409;
    } catch {
      return false;
    } finally {
      queueMicrotask(() => {
        refreshInFlight = null;
      });
    }
  })();
  return refreshInFlight;
}

export function createAuthFetch(baseFetch: typeof fetch = fetch): typeof fetch {
  return async (input, init) => {
    const original = new Request(input, { credentials: "same-origin", ...init });
    const retryCopy = original.clone();
    const response = await baseFetch(withCsrf(original));

    if (response.status !== 401 || NO_REFRESH_PATHS.has(new URL(original.url).pathname)) {
      return response;
    }
    if (!REFRESHABLE_CODES.has((await errorCode(response)) ?? "")) return response;

    const refreshed = await refreshSession(baseFetch, new URL(original.url).origin);
    if (!refreshed) return response;
    return baseFetch(withCsrf(retryCopy));
  };
}

export const api = createClient<paths>({
  baseUrl: typeof window === "undefined" ? "http://localhost" : window.location.origin,
  fetch: createAuthFetch(watchedFetch),
});

interface ErrorEnvelope {
  error?: {
    code?: string;
    message?: string;
    details?: Record<string, unknown>;
    request_id?: string;
  };
}

/** Unwrap an openapi-fetch result, throwing ApiError on failure. */
export function unwrap<T>(result: { data?: T; error?: unknown; response: Response }): T {
  if (result.response.ok) return result.data as T;
  const envelope = (result.error ?? {}) as ErrorEnvelope;
  throw new ApiError(
    result.response.status,
    envelope.error?.code ?? "http_error",
    envelope.error?.message ?? `Request failed with status ${result.response.status}.`,
    envelope.error?.details ?? {},
    envelope.error?.request_id ?? result.response.headers.get("x-request-id"),
  );
}
