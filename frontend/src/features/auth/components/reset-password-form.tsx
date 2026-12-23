"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { CircleCheck } from "lucide-react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useEffect, useMemo, useState } from "react";
import { useForm } from "react-hook-form";

import { describeError } from "@/components/states/error-state";
import { Button } from "@/components/ui/button";
import { FormField } from "@/components/ui/form-field";
import { useResetPassword } from "@/features/auth/api";
import { AuthHeading, FormAlert } from "@/features/auth/components/auth-layout";
import { PasswordInput } from "@/features/auth/components/password-input";
import {
  DEFAULT_PASSWORD_MIN_LENGTH,
  resetPasswordSchema,
  type ResetPasswordValues,
} from "@/features/auth/schemas";
import { applyServerErrors } from "@/features/auth/server-errors";
import { useCapabilities } from "@/features/system/capabilities";
import { ApiError } from "@/services/api-client";
import { useI18n } from "@/i18n";

/** Reads the one-time token and removes it from the address bar and history. */
function useResetToken(): string | null {
  const searchParams = useSearchParams();
  const [token] = useState(() => searchParams.get("token"));
  useEffect(() => {
    if (token) window.history.replaceState(null, "", window.location.pathname);
  }, [token]);
  return token;
}

export function ResetPasswordForm() {
  const { t } = useI18n();
  const token = useResetToken();
  const reset = useResetPassword();
  const capabilities = useCapabilities();
  const minLength = capabilities.data?.auth.password_min_length ?? DEFAULT_PASSWORD_MIN_LENGTH;
  const schema = useMemo(() => resetPasswordSchema(minLength, t), [minLength, t]);
  const [done, setDone] = useState(false);
  const [linkInvalid, setLinkInvalid] = useState(false);

  const form = useForm<ResetPasswordValues>({
    resolver: zodResolver(schema),
    defaultValues: { password: "", confirm: "" },
  });
  const { errors, isSubmitting } = form.formState;

  async function onSubmit(values: ResetPasswordValues) {
    if (!token) return;
    try {
      await reset.mutateAsync({ token, password: values.password });
      setDone(true);
    } catch (error) {
      if (error instanceof ApiError && error.code === "invalid_reset_token") {
        setLinkInvalid(true);
      } else if (!applyServerErrors(error, form.setError, ["password"])) {
        form.setError("root.server", { message: describeError(error, t) });
      }
    }
  }

  if (!token || linkInvalid) {
    return (
      <>
        <AuthHeading
          title={token ? t("This link has expired") : t("This link is incomplete")}
          description={
            token
              ? t(
                  "Reset links work once and expire after a short time. Request a new one to continue.",
                )
              : t("Open the link from the email again, or request a new one.")
          }
        />
        <Button asChild size="lg" className="w-full">
          <Link href="/forgot-password">{t("Request a new link")}</Link>
        </Button>
      </>
    );
  }

  if (done) {
    return (
      <>
        <CircleCheck aria-hidden className="mb-4 size-6 text-success" />
        <AuthHeading
          title={t("Password updated")}
          description={t("You were signed out on every device. Sign in with your new password.")}
        />
        <Button asChild size="lg" className="w-full">
          <Link href="/login">{t("Sign in")}</Link>
        </Button>
      </>
    );
  }

  return (
    <>
      <AuthHeading
        title={t("Choose a new password")}
        description={t("After this, you will be signed out everywhere.")}
      />
      <form noValidate onSubmit={form.handleSubmit(onSubmit)} className="grid gap-5">
        <FormAlert message={errors.root?.server?.message} />
        <FormField
          label={t("New password")}
          error={errors.password?.message}
          hint={t("At least {minLength} characters.", { minLength })}
        >
          {(control) => (
            <PasswordInput
              {...control}
              {...form.register("password")}
              autoComplete="new-password"
              autoFocus
            />
          )}
        </FormField>
        <FormField label={t("Confirm new password")} error={errors.confirm?.message}>
          {(control) => (
            <PasswordInput {...control} {...form.register("confirm")} autoComplete="new-password" />
          )}
        </FormField>
        <Button type="submit" size="lg" loading={isSubmitting} className="mt-1 w-full">
          {t("Update password")}
        </Button>
      </form>
    </>
  );
}
