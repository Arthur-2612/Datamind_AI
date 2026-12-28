import { z } from "zod";

import { translate, type I18n } from "@/i18n";

/** Sem tradutor (ex.: nos testes), as mensagens saem em inglês. */
const english: I18n["t"] = (key, params) => translate("en", key, params);

/** Server floor for the configurable minimum; the real value comes from capabilities. */
export const DEFAULT_PASSWORD_MIN_LENGTH = 10;
export const PASSWORD_MAX_LENGTH = 128;

// As mensagens dependem do idioma, então cada esquema é criado com o tradutor `t`.
function emailField(t: I18n["t"]) {
  return z
    .string()
    .trim()
    .min(1, t("Enter your email address."))
    .max(320, t("This email address is too long."))
    .pipe(z.email(t("Enter a valid email address.")));
}

/**
 * Mirrors the server policy so most mistakes are caught before a round trip.
 * The server remains the authority and its messages are shown when it disagrees.
 */
export function newPasswordSchema(minLength: number, t: I18n["t"] = english) {
  return z
    .string()
    .min(minLength, t("Use at least {count} characters.", { count: minLength }))
    .max(PASSWORD_MAX_LENGTH, t("Use at most {count} characters.", { count: PASSWORD_MAX_LENGTH }))
    .refine((value) => value.trim().length > 0, t("The password must not be blank."))
    .refine((value) => new Set(value).size >= 4, t("The password is too repetitive."));
}

function rejectEmailInPassword(t: I18n["t"]) {
  return <T extends { email: string; password: string }>(value: T, ctx: z.RefinementCtx) => {
    const local = value.email.split("@")[0]?.toLocaleLowerCase() ?? "";
    if (local.length >= 4 && value.password.toLocaleLowerCase().includes(local)) {
      ctx.addIssue({
        code: "custom",
        path: ["password"],
        message: t("The password must not contain your email address."),
      });
    }
  };
}

export function loginSchema(t: I18n["t"] = english) {
  return z.object({
    email: emailField(t),
    password: z.string().min(1, t("Enter your password.")),
  });
}
export type LoginValues = z.infer<ReturnType<typeof loginSchema>>;

export function registerSchema(
  minLength: number,
  t: I18n["t"] = english,
  { inviteRequired = false } = {},
) {
  return z
    .object({
      name: z
        .string()
        .trim()
        .min(1, t("Enter your name."))
        .max(120, t("Use at most {count} characters.", { count: 120 })),
      email: emailField(t),
      password: newPasswordSchema(minLength, t),
      invite_code: z
        .string()
        .trim()
        .max(200, t("Use at most {count} characters.", { count: 200 }))
        .refine((value) => !inviteRequired || value !== "", t("Enter your invite code.")),
    })
    .superRefine(rejectEmailInPassword(t));
}
export type RegisterValues = z.infer<ReturnType<typeof registerSchema>>;

export function forgotPasswordSchema(t: I18n["t"] = english) {
  return z.object({ email: emailField(t) });
}
export type ForgotPasswordValues = z.infer<ReturnType<typeof forgotPasswordSchema>>;

export function resetPasswordSchema(minLength: number, t: I18n["t"] = english) {
  return z
    .object({
      password: newPasswordSchema(minLength, t),
      confirm: z.string(),
    })
    .refine((value) => value.password === value.confirm, {
      path: ["confirm"],
      message: t("The passwords do not match."),
    });
}
export type ResetPasswordValues = z.infer<ReturnType<typeof resetPasswordSchema>>;

/**
 * Accepts only same-origin absolute paths so `?next=` cannot redirect off-site
 * (rejects "//evil.test", "/\\evil.test" and full URLs).
 */
export function safeNextPath(value: string | null | undefined, fallback = "/overview"): string {
  if (!value || !value.startsWith("/") || value.startsWith("//") || value.startsWith("/\\")) {
    return fallback;
  }
  try {
    const url = new URL(value, "http://same-origin.invalid");
    if (url.origin !== "http://same-origin.invalid") return fallback;
    return `${url.pathname}${url.search}${url.hash}`;
  } catch {
    return fallback;
  }
}
