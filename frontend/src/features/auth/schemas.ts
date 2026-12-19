import { z } from "zod";

/** Server floor for the configurable minimum; the real value comes from capabilities. */
export const DEFAULT_PASSWORD_MIN_LENGTH = 10;
export const PASSWORD_MAX_LENGTH = 128;

const email = z
  .string()
  .trim()
  .min(1, "Enter your email address.")
  .max(320, "This email address is too long.")
  .pipe(z.email("Enter a valid email address."));

/**
 * Mirrors the server policy so most mistakes are caught before a round trip.
 * The server remains the authority and its messages are shown when it disagrees.
 */
export function newPasswordSchema(minLength: number) {
  return z
    .string()
    .min(minLength, `Use at least ${minLength} characters.`)
    .max(PASSWORD_MAX_LENGTH, `Use at most ${PASSWORD_MAX_LENGTH} characters.`)
    .refine((value) => value.trim().length > 0, "The password must not be blank.")
    .refine((value) => new Set(value).size >= 4, "The password is too repetitive.");
}

function rejectEmailInPassword<T extends { email: string; password: string }>(
  value: T,
  ctx: z.RefinementCtx,
) {
  const local = value.email.split("@")[0]?.toLocaleLowerCase() ?? "";
  if (local.length >= 4 && value.password.toLocaleLowerCase().includes(local)) {
    ctx.addIssue({
      code: "custom",
      path: ["password"],
      message: "The password must not contain your email address.",
    });
  }
}

export const loginSchema = z.object({
  email,
  password: z.string().min(1, "Enter your password."),
});
export type LoginValues = z.infer<typeof loginSchema>;

export function registerSchema(minLength: number) {
  return z
    .object({
      name: z.string().trim().min(1, "Enter your name.").max(120, "Use at most 120 characters."),
      email,
      password: newPasswordSchema(minLength),
    })
    .superRefine(rejectEmailInPassword);
}
export type RegisterValues = z.infer<ReturnType<typeof registerSchema>>;

export const forgotPasswordSchema = z.object({ email });
export type ForgotPasswordValues = z.infer<typeof forgotPasswordSchema>;

export function resetPasswordSchema(minLength: number) {
  return z
    .object({
      password: newPasswordSchema(minLength),
      confirm: z.string(),
    })
    .refine((value) => value.password === value.confirm, {
      path: ["confirm"],
      message: "The passwords do not match.",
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
