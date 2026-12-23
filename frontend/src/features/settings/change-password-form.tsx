"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { useMemo } from "react";
import { useForm } from "react-hook-form";
import { z } from "zod";

import { describeError } from "@/components/states/error-state";
import { Button } from "@/components/ui/button";
import { FormField } from "@/components/ui/form-field";
import { toast } from "@/components/ui/toaster";
import { useChangePassword } from "@/features/auth/api";
import { FormAlert } from "@/features/auth/components/auth-layout";
import { PasswordInput } from "@/features/auth/components/password-input";
import { DEFAULT_PASSWORD_MIN_LENGTH, newPasswordSchema } from "@/features/auth/schemas";
import { applyServerErrors } from "@/features/auth/server-errors";
import { useCapabilities } from "@/features/system/capabilities";
import { ApiError } from "@/services/api-client";
import { useI18n, type I18n } from "@/i18n";

function changePasswordSchema(minLength: number, t: I18n["t"]) {
  return z
    .object({
      current_password: z.string().min(1, t("Enter your current password.")),
      new_password: newPasswordSchema(minLength, t),
    })
    .refine((v) => v.current_password !== v.new_password, {
      path: ["new_password"],
      message: t("Choose a password different from the current one."),
    });
}
type ChangePasswordValues = z.infer<ReturnType<typeof changePasswordSchema>>;

export function ChangePasswordForm() {
  const { t } = useI18n();
  const change = useChangePassword();
  const capabilities = useCapabilities();
  const minLength = capabilities.data?.auth.password_min_length ?? DEFAULT_PASSWORD_MIN_LENGTH;
  const schema = useMemo(() => changePasswordSchema(minLength, t), [minLength, t]);
  const form = useForm<ChangePasswordValues>({
    resolver: zodResolver(schema),
    defaultValues: { current_password: "", new_password: "" },
  });
  const { errors, isSubmitting } = form.formState;

  async function onSubmit(values: ChangePasswordValues) {
    try {
      await change.mutateAsync(values);
      form.reset();
      toast.success(t("Password changed"), {
        description: t("Your other sessions were signed out."),
      });
    } catch (error) {
      if (error instanceof ApiError && error.code === "invalid_credentials") {
        form.setError("current_password", { message: error.message }, { shouldFocus: true });
      } else if (error instanceof ApiError && error.code === "weak_password") {
        form.setError("new_password", { message: error.message }, { shouldFocus: true });
      } else if (!applyServerErrors(error, form.setError, ["current_password", "new_password"])) {
        form.setError("root.server", { message: describeError(error, t) });
      }
    }
  }

  return (
    <form noValidate onSubmit={form.handleSubmit(onSubmit)} className="grid max-w-md gap-5">
      <FormAlert message={errors.root?.server?.message} />
      <FormField label={t("Current password")} error={errors.current_password?.message}>
        {(control) => (
          <PasswordInput
            {...control}
            {...form.register("current_password")}
            autoComplete="current-password"
          />
        )}
      </FormField>
      <FormField
        label={t("New password")}
        error={errors.new_password?.message}
        hint={t("At least {minLength} characters. Other devices will be signed out.", {
          minLength,
        })}
      >
        {(control) => (
          <PasswordInput
            {...control}
            {...form.register("new_password")}
            autoComplete="new-password"
          />
        )}
      </FormField>
      <div>
        <Button type="submit" loading={isSubmitting}>
          {t("Change password")}
        </Button>
      </div>
    </form>
  );
}
