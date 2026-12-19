"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { MailCheck } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { useForm } from "react-hook-form";

import { describeError, ErrorState } from "@/components/states/error-state";
import { Button } from "@/components/ui/button";
import { FormField } from "@/components/ui/form-field";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { useForgotPassword } from "@/features/auth/api";
import { AuthHeading, FormAlert } from "@/features/auth/components/auth-layout";
import { forgotPasswordSchema, type ForgotPasswordValues } from "@/features/auth/schemas";
import { applyServerErrors } from "@/features/auth/server-errors";
import { useCapabilities } from "@/features/system/capabilities";

function BackToSignIn() {
  return (
    <p className="mt-8 text-base text-fg-muted">
      Remembered it?{" "}
      <Link href="/login" className="font-medium text-primary hover:underline">
        Back to sign in
      </Link>
    </p>
  );
}

export function ForgotPasswordForm() {
  const capabilities = useCapabilities();
  const forgot = useForgotPassword();
  const [sentTo, setSentTo] = useState<string | null>(null);
  const form = useForm<ForgotPasswordValues>({
    resolver: zodResolver(forgotPasswordSchema),
    defaultValues: { email: "" },
  });
  const { errors, isSubmitting } = form.formState;

  async function onSubmit(values: ForgotPasswordValues) {
    try {
      await forgot.mutateAsync(values);
      setSentTo(values.email);
    } catch (error) {
      if (!applyServerErrors(error, form.setError, ["email"])) {
        form.setError("root.server", { message: describeError(error) });
      }
    }
  }

  if (capabilities.isPending) {
    return (
      <div role="status" aria-label="Loading" className="grid gap-4">
        <Skeleton className="h-7 w-2/3" />
        <Skeleton className="h-5" />
        <Skeleton className="mt-4 h-9" />
      </div>
    );
  }

  if (capabilities.isError) {
    return (
      <>
        <AuthHeading title="Reset your password" />
        <ErrorState
          error={capabilities.error}
          onRetry={() => capabilities.refetch()}
          retrying={capabilities.isFetching}
        />
        <BackToSignIn />
      </>
    );
  }

  if (!capabilities.data.auth.password_recovery_available) {
    return (
      <>
        <AuthHeading
          title="Password recovery is not set up"
          description="This server has no email service configured, so it cannot send reset links. Ask the administrator to configure SMTP, or to reset the password for you."
        />
        <BackToSignIn />
      </>
    );
  }

  if (sentTo) {
    return (
      <>
        <MailCheck aria-hidden className="mb-4 size-6 text-success" />
        <AuthHeading
          title="Check your email"
          description={
            <>
              If an account exists for <span className="font-medium text-fg">{sentTo}</span>, a link
              to choose a new password is on its way. The link works once.
            </>
          }
        />
        <BackToSignIn />
      </>
    );
  }

  return (
    <>
      <AuthHeading
        title="Reset your password"
        description="Enter the email you signed up with and we will send you a link to choose a new password."
      />
      <form noValidate onSubmit={form.handleSubmit(onSubmit)} className="grid gap-5">
        <FormAlert message={errors.root?.server?.message} />
        <FormField label="Email" error={errors.email?.message}>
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
        <Button type="submit" size="lg" loading={isSubmitting} className="mt-1 w-full">
          Send reset link
        </Button>
      </form>
      <BackToSignIn />
    </>
  );
}
