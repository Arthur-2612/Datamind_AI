"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { useForm } from "react-hook-form";
import { z } from "zod";

import { describeError } from "@/components/states/error-state";
import { Button } from "@/components/ui/button";
import { FormField } from "@/components/ui/form-field";
import { Input } from "@/components/ui/input";
import { toast } from "@/components/ui/toaster";
import { useUpdateProfile, type User } from "@/features/auth/api";
import { FormAlert } from "@/features/auth/components/auth-layout";
import { applyServerErrors } from "@/features/auth/server-errors";
import { useI18n, type I18n } from "@/i18n";

function profileSchema(t: I18n["t"]) {
  return z.object({
    name: z
      .string()
      .trim()
      .min(1, t("Enter your name."))
      .max(120, t("Use at most {count} characters.", { count: 120 })),
  });
}
type ProfileValues = z.infer<ReturnType<typeof profileSchema>>;

export function ProfileForm({ user }: { user: User }) {
  const { t } = useI18n();
  const update = useUpdateProfile();
  const form = useForm<ProfileValues>({
    resolver: zodResolver(profileSchema(t)),
    values: { name: user.name },
  });
  const { errors, isSubmitting, isDirty } = form.formState;

  async function onSubmit(values: ProfileValues) {
    try {
      await update.mutateAsync(values);
      toast.success(t("Profile saved"));
    } catch (error) {
      if (!applyServerErrors(error, form.setError, ["name"])) {
        form.setError("root.server", { message: describeError(error, t) });
      }
    }
  }

  return (
    <form noValidate onSubmit={form.handleSubmit(onSubmit)} className="grid max-w-md gap-5">
      <FormAlert message={errors.root?.server?.message} />
      <FormField label={t("Name")} error={errors.name?.message}>
        {(control) => <Input {...control} {...form.register("name")} autoComplete="name" />}
      </FormField>
      <FormField label={t("Email")} hint={t("Changing the email address is not supported yet.")}>
        {(control) => <Input {...control} value={user.email} readOnly disabled />}
      </FormField>
      <div>
        <Button type="submit" loading={isSubmitting} disabled={!isDirty}>
          {t("Save profile")}
        </Button>
      </div>
    </form>
  );
}
