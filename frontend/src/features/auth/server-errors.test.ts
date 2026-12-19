import { describe, expect, it, vi } from "vitest";

import { applyServerErrors } from "@/features/auth/server-errors";
import { ApiError } from "@/services/api-client";

type Values = { email: string; password: string };
const FIELDS = ["email", "password"] as const;

describe("applyServerErrors", () => {
  it("puts validation errors on the named fields", () => {
    const setError = vi.fn();
    const error = new ApiError(422, "validation_error", "Invalid", {
      fields: [{ field: "email", message: "value is not a valid email address", code: "x" }],
    });
    expect(applyServerErrors<Values>(error, setError, FIELDS)).toBe(true);
    expect(setError).toHaveBeenCalledWith("email", {
      type: "server",
      message: "value is not a valid email address",
    });
  });

  it("maps field-specific codes to their field", () => {
    const setError = vi.fn();
    applyServerErrors<Values>(
      new ApiError(409, "email_taken", "An account with this email already exists."),
      setError,
      FIELDS,
    );
    expect(setError).toHaveBeenCalledWith(
      "email",
      { type: "server", message: "An account with this email already exists." },
      { shouldFocus: true },
    );
  });

  it("falls back to a form-level error", () => {
    const setError = vi.fn();
    applyServerErrors<Values>(
      new ApiError(401, "invalid_credentials", "Invalid email or password."),
      setError,
      FIELDS,
    );
    expect(setError).toHaveBeenCalledWith("root.server", {
      type: "server",
      message: "Invalid email or password.",
    });
  });

  it("ignores non-API errors so the caller can handle them", () => {
    const setError = vi.fn();
    expect(applyServerErrors<Values>(new TypeError("offline"), setError, FIELDS)).toBe(false);
    expect(setError).not.toHaveBeenCalled();
  });
});
