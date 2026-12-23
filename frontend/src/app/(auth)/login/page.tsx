import type { Metadata } from "next";

import { pageMetadata } from "@/i18n/server";

import { LoginForm } from "@/features/auth/components/login-form";

export function generateMetadata(): Promise<Metadata> {
  return pageMetadata("Sign in");
}

export default function LoginPage() {
  return <LoginForm />;
}
