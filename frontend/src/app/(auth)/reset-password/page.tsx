import type { Metadata } from "next";

import { pageMetadata } from "@/i18n/server";

import { ResetPasswordForm } from "@/features/auth/components/reset-password-form";

// The URL carries a one-time token: never send it to other origins in a Referer.
export async function generateMetadata(): Promise<Metadata> {
  return { ...(await pageMetadata("Choose a new password")), referrer: "no-referrer" };
}

export default function ResetPasswordPage() {
  return <ResetPasswordForm />;
}
