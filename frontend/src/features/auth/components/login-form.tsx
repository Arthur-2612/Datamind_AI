"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useForm } from "react-hook-form";

import { Button } from "@/components/ui/button";
import { FormField } from "@/components/ui/form-field";
import { Input } from "@/components/ui/input";
import { describeError } from "@/components/states/error-state";
import { useLogin } from "@/features/auth/api";
import { AuthHeading, FormAlert } from "@/features/auth/components/auth-layout";
import { PasswordInput } from "@/features/auth/components/password-input";
import { loginSchema, safeNextPath, type LoginValues } from "@/features/auth/schemas";
import { applyServerErrors } from "@/features/auth/server-errors";
import { useCapabilities } from "@/features/system/capabilities";
import { useI18n } from "@/i18n";

export function LoginForm() {
  const { t } = useI18n();
  const router = useRouter();
  const searchParams = useSearchParams();
  const login = useLogin();
  const capabilities = useCapabilities();
  const form = useForm<LoginValues>({
    resolver: zodResolver(loginSchema(t)),
    defaultValues: { email: "", password: "" },
  });
  const { errors, isSubmitting } = form.formState;

  async function onSubmit(values: LoginValues) {
    try {
      await login.mutateAsync(values);
      router.replace(safeNextPath(searchParams.get("next")));
    } catch (error) {
      if (!applyServerErrors(error, form.setError, ["email", "password"])) {
        form.setError("root.server", { message: describeError(error, t) });
      }
    }
  }

  const recoveryAvailable = capabilities.data?.auth.password_recovery_available ?? false;
  const sessionEnded = searchParams.get("reason") === "session_expired";

  return (
    <>
      <AuthHeading
        title={t("Sign in to DataMind")}
        description={t("Continue to your projects and analyses.")}
      />
      <form noValidate onSubmit={form.handleSubmit(onSubmit)} className="grid gap-5">
        {sessionEnded && !errors.root?.server ? (
          <p
            role="status"
            className="rounded-md border border-border bg-surface px-3 py-2.5 text-base text-fg-muted"
          >
            {t("Your session ended. Sign in again to continue.")}
          </p>
        ) : null}
        <FormAlert message={errors.root?.server?.message} />
        <FormField label={t("Email")} error={errors.email?.message}>
          {(control) => (
            <Input
              {...control}
              {...form.register("email")}
              type="email"
              autoComplete="email"
              autoFocus
            />
          )}
        </FormField>
        <FormField
          label={t("Password")}
          error={errors.password?.message}
          labelAside={
            recoveryAvailable ? (
              <Link href="/forgot-password" className="text-sm text-primary hover:underline">
                {t("Forgot password?")}
              </Link>
            ) : null
          }
        >
          {(control) => (
            <PasswordInput
              {...control}
              {...form.register("password")}
              autoComplete="current-password"
            />
          )}
        </FormField>
        <Button type="submit" size="lg" loading={isSubmitting} className="mt-1 w-full">
          {t("Sign in")}
        </Button>
      </form>
      <p className="mt-8 text-base text-fg-muted">
        {t("New to DataMind?")}{" "}
        <Link href="/register" className="font-medium text-primary hover:underline">
          {t("Create an account")}
        </Link>
      </p>
    </>
  );
}
