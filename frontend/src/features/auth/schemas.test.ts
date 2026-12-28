import { describe, expect, it } from "vitest";

import {
  loginSchema,
  registerSchema,
  resetPasswordSchema,
  safeNextPath,
} from "@/features/auth/schemas";

function messages(result: { success: boolean; error?: { issues: { message: string }[] } }) {
  return result.success ? [] : (result.error?.issues.map((i) => i.message) ?? []);
}

describe("registerSchema", () => {
  const schema = registerSchema(10);

  it("accepts a valid registration and normalizes whitespace", () => {
    const result = schema.safeParse({
      name: "  Ana Silva ",
      email: " ana@example.com ",
      password: "correct horse battery",
      invite_code: "",
    });
    expect(result.success).toBe(true);
    expect(result.data).toMatchObject({ name: "Ana Silva", email: "ana@example.com" });
  });

  it("applies the configured minimum length", () => {
    expect(
      messages(
        schema.safeParse({ name: "A", email: "a@b.co", password: "short", invite_code: "" }),
      ),
    ).toContain("Use at least 10 characters.");
    expect(
      registerSchema(12).safeParse({
        name: "A",
        email: "a@b.co",
        password: "abcdefghij",
        invite_code: "",
      }).success,
    ).toBe(false);
  });

  it("rejects repetitive passwords and passwords containing the email", () => {
    expect(
      messages(
        schema.safeParse({ name: "A", email: "a@b.co", password: "aaaaaaaaaaaa", invite_code: "" }),
      ),
    ).toContain("The password is too repetitive.");
    expect(
      messages(
        schema.safeParse({
          name: "A",
          email: "maria@b.co",
          password: "xxMARIA-2026!",
          invite_code: "",
        }),
      ),
    ).toContain("The password must not contain your email address.");
  });

  it("asks for the invite code only when the server needs one", () => {
    const values = {
      name: "Ana",
      email: "ana@example.com",
      password: "correct horse battery",
      invite_code: " ",
    };
    expect(schema.safeParse(values).success).toBe(true);
    const invited = registerSchema(10, undefined, { inviteRequired: true });
    expect(messages(invited.safeParse(values))).toEqual(["Enter your invite code."]);
    expect(invited.safeParse({ ...values, invite_code: "abc" }).success).toBe(true);
  });
});

describe("loginSchema", () => {
  it("requires an email and a password", () => {
    expect(messages(loginSchema().safeParse({ email: "nope", password: "" }))).toEqual([
      "Enter a valid email address.",
      "Enter your password.",
    ]);
  });
});

describe("resetPasswordSchema", () => {
  it("requires matching confirmation", () => {
    const result = resetPasswordSchema(10).safeParse({
      password: "a fine password",
      confirm: "a fine passwork",
    });
    expect(messages(result)).toEqual(["The passwords do not match."]);
  });
});

describe("safeNextPath", () => {
  it.each([
    ["/projects?tab=1", "/projects?tab=1"],
    [null, "/overview"],
    ["", "/overview"],
    ["https://evil.test/x", "/overview"],
    ["//evil.test/x", "/overview"],
    ["/\\evil.test", "/overview"],
    ["javascript:alert(1)", "/overview"],
  ])("%s -> %s", (input, expected) => {
    expect(safeNextPath(input)).toBe(expected);
  });
});
