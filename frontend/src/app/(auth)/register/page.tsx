import type { Metadata } from "next";

import { pageMetadata } from "@/i18n/server";

import { RegisterForm } from "@/features/auth/components/register-form";

export function generateMetadata(): Promise<Metadata> {
  return pageMetadata("Create account");
}

export default function RegisterPage() {
  return <RegisterForm />;
}
