"use client";

import { useQueryClient } from "@tanstack/react-query";
import { Info } from "lucide-react";
import { useEffect, useRef } from "react";

import { Spinner } from "@/components/ui/spinner";
import { useCapabilities } from "@/features/system/capabilities";
import { useI18n } from "@/i18n";
import { useServerWaking } from "@/services/server-status";

/**
 * A faixa no alto da página (ADR-0024). Mostra uma coisa de cada vez: que o
 * servidor está acordando ou, numa demonstração, que os dados devem ser
 * fictícios. Numa instalação comum ela não aparece.
 */
export function ServerNotice() {
  const { t } = useI18n();
  const capabilities = useCapabilities().data;
  // Só uma demonstração dorme. Antes da primeira resposta ainda não sabemos se
  // é uma, e é justamente nessa hora que o aviso faz falta.
  const waking = useServerWaking() && capabilities?.demo !== false;
  useRetryAfterWaking(waking);

  if (waking) {
    return (
      <Strip icon={<Spinner />}>{t("Waking up the server. This takes about a minute.")}</Strip>
    );
  }
  if (!capabilities?.demo) return null;
  return (
    <Strip icon={<Info aria-hidden className="size-4 shrink-0" />}>
      {capabilities.llm_configured
        ? t(
            "Demo: use made-up data only. It may be deleted, and Google may read what the AI receives.",
          )
        : t("Demo: use made-up data only. It may be deleted.")}
    </Strip>
  );
}

/** Quando o servidor volta, refaz sozinho o que falhou enquanto ele dormia. */
function useRetryAfterWaking(waking: boolean) {
  const queryClient = useQueryClient();
  const wasWaking = useRef(false);
  useEffect(() => {
    if (wasWaking.current && !waking) {
      void queryClient.refetchQueries({ predicate: (query) => query.state.status === "error" });
    }
    wasWaking.current = waking;
  }, [waking, queryClient]);
}

function Strip({ icon, children }: { icon: React.ReactNode; children: React.ReactNode }) {
  return (
    <div
      role="status"
      className="relative z-40 flex items-start justify-center gap-2 bg-warning-subtle px-4 py-2 text-sm text-fg md:px-12 [&>svg]:mt-0.5"
    >
      {icon}
      <p className="text-pretty">{children}</p>
    </div>
  );
}
