"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useMemo } from "react";
import { useForm } from "react-hook-form";

import { describeError } from "@/components/states/error-state";
import { Button } from "@/components/ui/button";
import { FormField } from "@/components/ui/form-field";
import { Input } from "@/components/ui/input";
import { useRegister } from "@/features/auth/api";
import { AuthHeading, FormAlert } from "@/features/auth/components/auth-layout";
import { PasswordInput } from "@/features/auth/components/password-input";
import {
  DEFAULT_PASSWORD_MIN_LENGTH,
  registerSchema,
  type RegisterValues,
} from "@/features/auth/schemas";
import { applyServerErrors } from "@/features/auth/server-errors";
import { useCapabilities } from "@/features/system/capabilities";

export function RegisterForm() {
  const router = useRouter();
  const register = useRegister();
  const capabilities = useCapabilities();
  const minLength = capabilities.data?.auth.password_min_length ?? DEFAULT_PASSWORD_MIN_LENGTH;
  const schema = useMemo(() => registerSchema(minLength), [minLength]);

  const form = useForm<RegisterValues>({
    resolver: zodResolver(schema),
    defaultValues: { name: "", email: "", password: "" },
  });
  const { errors, isSubmitting } = form.formState;

  async function onSubmit(values: RegisterValues) {
    try {
      await register.mutateAsync(values);
      router.replace("/overview");
    } catch (error) {
      if (!applyServerErrors(error, form.setError, ["name", "email", "password"])) {
        form.setError("root.server", { message: describeError(error) });
      }
    }
  }

  return (
    <>
      <AuthHeading
        title="Create your account"
        description="Upload a dataset and ask questions about it in plain language."
      />
      <form noValidate onSubmit={form.handleSubmit(onSubmit)} className="grid gap-5">
        <FormAlert message={errors.root?.server?.message} />
        <FormField label="Name" error={errors.name?.message}>
          {(control) => (
            <Input {...control} {...form.register("name")} autoComplete="name" autoFocus />
          )}
        </FormField>
        <FormField label="Email" error={errors.email?.message}>
          {(control) => (
            <Input {...control} {...form.register("email")} type="email" autoComplete="email" />
          )}
        </FormField>
        <FormField
          label="Password"
          error={errors.password?.message}
          hint={`At least ${minLength} characters. A short sentence works well.`}
        >
          {(control) => (
            <PasswordInput
              {...control}
              {...form.register("password")}
              autoComplete="new-password"
            />
          )}
        </FormField>
        <Button type="submit" size="lg" loading={isSubmitting} className="mt-1 w-full">
          Create account
        </Button>
      </form>
      <p className="mt-8 text-base text-fg-muted">
        Already have an account?{" "}
        <Link href="/login" className="font-medium text-primary hover:underline">
          Sign in
        </Link>
      </p>
    </>
  );
}
