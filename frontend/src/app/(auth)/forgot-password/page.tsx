import type { Metadata } from "next";

import { pageMetadata } from "@/i18n/server";

import { ForgotPasswordForm } from "@/features/auth/components/forgot-password-form";

export function generateMetadata(): Promise<Metadata> {
  return pageMetadata("Reset password");
}

export default function ForgotPasswordPage() {
  return <ForgotPasswordForm />;
}
