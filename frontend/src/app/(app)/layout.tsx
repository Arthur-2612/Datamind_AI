import { Suspense } from "react";

import { SessionGate } from "@/features/auth/components/session-gate";
import { WorkspaceLoading } from "@/features/auth/components/workspace-loading";

// O SessionGate lê a URL atual (usePathname). Em páginas com parte dinâmica na
// URL, como /datasets/<id>, o Next exige que quem lê a URL fique dentro de um
// <Suspense>, que mostra o "fallback" até a página ser montada no navegador.
export default function AppLayout({ children }: { children: React.ReactNode }) {
  return (
    <Suspense fallback={<WorkspaceLoading />}>
      <SessionGate>{children}</SessionGate>
    </Suspense>
  );
}
