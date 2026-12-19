import { Suspense } from "react";

import { AuthLayout } from "@/features/auth/components/auth-layout";

export default function Layout({ children }: { children: React.ReactNode }) {
  // Forms read search params on the client; Suspense keeps the shell prerendered.
  return (
    <AuthLayout>
      <Suspense>{children}</Suspense>
    </AuthLayout>
  );
}
