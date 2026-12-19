import { describe, expect, it } from "vitest";

import { createQueryClient } from "@/lib/query-client";

type RetryFn = (failureCount: number, error: unknown) => boolean;

function retryPolicy(): RetryFn {
  const retry = createQueryClient().getDefaultOptions().queries?.retry;
  if (typeof retry !== "function") throw new Error("retry policy must be a function");
  return retry as RetryFn;
}

describe("query client retry policy", () => {
  it("does not retry client errors", () => {
    const retry = retryPolicy();
    expect(retry(0, { status: 404 })).toBe(false);
    expect(retry(0, { status: 401 })).toBe(false);
  });

  it("retries server and network errors twice", () => {
    const retry = retryPolicy();
    expect(retry(0, { status: 503 })).toBe(true);
    expect(retry(1, new TypeError("network"))).toBe(true);
    expect(retry(2, { status: 500 })).toBe(false);
  });

  it("never retries mutations", () => {
    expect(createQueryClient().getDefaultOptions().mutations?.retry).toBe(false);
  });
});
