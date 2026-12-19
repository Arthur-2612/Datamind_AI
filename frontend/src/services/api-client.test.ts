import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { ApiError, createAuthFetch, readCookie, unwrap } from "@/services/api-client";

function json(status: number, body: unknown): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json" },
  });
}

const expired = () => json(401, { error: { code: "invalid_token", message: "expired" } });

describe("readCookie", () => {
  afterEach(() => {
    document.cookie = "dm_csrf=; max-age=0";
  });

  it("returns the decoded cookie value", () => {
    document.cookie = "dm_csrf=abc%3D123";
    expect(readCookie("dm_csrf")).toBe("abc=123");
    expect(readCookie("missing")).toBeNull();
  });
});

describe("createAuthFetch", () => {
  beforeEach(() => {
    document.cookie = "dm_csrf=csrf-value";
  });
  afterEach(() => {
    document.cookie = "dm_csrf=; max-age=0";
  });

  it("adds the CSRF header to mutating requests only", async () => {
    const base = vi.fn<typeof fetch>(async () => json(200, {}));
    const authFetch = createAuthFetch(base);

    await authFetch("http://local/api/v1/projects", { method: "POST" });
    await authFetch("http://local/api/v1/projects");

    const [post, get] = base.mock.calls.map(([request]) => request as Request);
    expect(post?.headers.get("X-CSRF-Token")).toBe("csrf-value");
    expect(get?.headers.get("X-CSRF-Token")).toBeNull();
  });

  it("refreshes once and retries after an expired access token", async () => {
    const base = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(expired())
      .mockResolvedValueOnce(new Response(null, { status: 204 }))
      .mockResolvedValueOnce(json(200, { ok: true }));
    const response = await createAuthFetch(base)("http://local/api/v1/auth-required");

    expect(response.status).toBe(200);
    const urls = base.mock.calls.map(([request]) => new URL((request as Request).url).pathname);
    expect(urls).toEqual([
      "/api/v1/auth-required",
      "/api/v1/auth/refresh",
      "/api/v1/auth-required",
    ]);
  });

  it("shares one refresh between concurrent requests", async () => {
    let refreshCalls = 0;
    const base = vi.fn<typeof fetch>(async (input) => {
      const path = new URL((input as Request).url).pathname;
      if (path === "/api/v1/auth/refresh") {
        refreshCalls += 1;
        return new Response(null, { status: 204 });
      }
      return refreshCalls === 0 ? expired() : json(200, {});
    });
    const authFetch = createAuthFetch(base);

    const results = await Promise.all([
      authFetch("http://local/api/v1/a"),
      authFetch("http://local/api/v1/b"),
    ]);
    expect(results.map((r) => r.status)).toEqual([200, 200]);
    expect(refreshCalls).toBe(1);
  });

  it("returns the original 401 when the refresh fails", async () => {
    const base = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(expired())
      .mockResolvedValueOnce(json(401, { error: { code: "invalid_session" } }));
    const response = await createAuthFetch(base)("http://local/api/v1/private");
    expect(response.status).toBe(401);
    expect(base).toHaveBeenCalledTimes(2);
  });

  it("does not refresh for credential endpoints", async () => {
    const base = vi.fn<typeof fetch>(async () => expired());
    const authFetch = createAuthFetch(base);
    await authFetch("http://local/api/v1/auth/login", { method: "POST" });
    await authFetch("http://local/api/v1/auth/logout", { method: "POST" });
    expect(base).toHaveBeenCalledTimes(2);
  });

  it("does not refresh for unrelated 401 codes", async () => {
    const base = vi.fn<typeof fetch>(async () =>
      json(401, { error: { code: "invalid_credentials" } }),
    );
    await createAuthFetch(base)("http://local/api/v1/private");
    expect(base).toHaveBeenCalledTimes(1);
  });

  it("refreshes for session-scoped auth endpoints such as /auth/me", async () => {
    const base = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(expired())
      .mockResolvedValueOnce(new Response(null, { status: 204 }))
      .mockResolvedValueOnce(json(200, { id: "u1" }));
    const response = await createAuthFetch(base)("http://local/api/v1/auth/me");
    expect(response.status).toBe(200);
    expect(base).toHaveBeenCalledTimes(3);
  });
});

describe("unwrap", () => {
  it("returns data for successful responses", () => {
    expect(unwrap({ data: { id: 1 }, response: new Response(null, { status: 200 }) })).toEqual({
      id: 1,
    });
  });

  it("throws ApiError with the server error envelope", () => {
    const error = {
      error: {
        code: "validation_error",
        message: "The request contains invalid data.",
        details: { fields: [{ field: "email", message: "invalid", code: "value_error" }] },
        request_id: "req-1",
      },
    };
    try {
      unwrap({ error, response: new Response(null, { status: 422 }) });
      expect.unreachable();
    } catch (caught) {
      expect(caught).toBeInstanceOf(ApiError);
      const apiError = caught as ApiError;
      expect(apiError.status).toBe(422);
      expect(apiError.code).toBe("validation_error");
      expect(apiError.fieldErrors[0]?.field).toBe("email");
      expect(apiError.requestId).toBe("req-1");
    }
  });
});
