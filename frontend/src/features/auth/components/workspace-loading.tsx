"use client";

/**
 * O carregamento (ADR-0023, item 3): dados soltos entram pela esquerda, montam
 * o "D", a linha do gráfico é traçada e fileiras organizadas saem pela direita.
 *
 * Não há porcentagem: o navegador não sabe quanto falta, e o projeto não
 * mostra número que não mediu.
 */
import { useEffect, useState } from "react";

import { FieldSlot } from "@/components/field/field";
import { loadingShape } from "@/components/field/logo-shape";
import { useStill } from "@/hooks/use-motion";
import { useI18n } from "@/i18n";

/** Tempo mínimo na tela ao abrir o site, aprovado na ADR-0023: o "D" se completa. */
export const INTRO_MS = 1_800;

/**
 * Verdadeiro enquanto a abertura ainda deve ficar na tela. Um clique ou uma
 * tecla pula; quem prefere menos movimento não espera nada.
 */
export function useIntro(): boolean {
  const still = useStill();
  const [finished, setFinished] = useState(false);

  useEffect(() => {
    const finish = () => setFinished(true);
    const timer = setTimeout(finish, INTRO_MS);
    window.addEventListener("pointerdown", finish);
    window.addEventListener("keydown", finish);
    return () => {
      clearTimeout(timer);
      window.removeEventListener("pointerdown", finish);
      window.removeEventListener("keydown", finish);
    };
  }, []);

  return !still && !finished;
}

export function WorkspaceLoading() {
  const { t } = useI18n();
  return (
    <div
      role="status"
      className="fixed inset-0 flex flex-col items-center justify-center gap-10 pb-10"
    >
      {/* Prioridade alta: a página já pode estar montada por baixo, com a forma dela. */}
      <FieldSlot shape={loadingShape} priority={10} className="size-[min(62vw,46vh,420px)]" />
      <p className="text-md text-fg-muted">{t("Loading your workspace")}</p>
    </div>
  );
}
