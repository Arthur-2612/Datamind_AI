"use client";

/**
 * Rodapé de uma lista paginada: o botão "Mostrar mais" enquanto ainda pode
 * haver linhas, e um aviso quando a lista chega ao máximo que o servidor envia.
 */
import { useI18n } from "@/i18n";

import { Button } from "./button";
import { Spinner } from "./spinner";

export function ShowMore({
  shown,
  limit,
  max,
  fetching,
  onMore,
  maxNote,
}: {
  /** Quantas linhas estão na tela. */
  shown: number;
  /** Quantas foram pedidas: se veio menos, não há mais nada. */
  limit: number;
  max: number;
  fetching: boolean;
  onMore: () => void;
  /** Aviso mostrado ao chegar em ``max``. */
  maxNote: React.ReactNode;
}) {
  const { t } = useI18n();
  if (shown >= max) return <p className="text-sm text-fg-muted">{maxNote}</p>;
  if (shown < limit) return null;
  return (
    <Button variant="secondary" className="justify-self-start" onClick={onMore} disabled={fetching}>
      {fetching ? <Spinner /> : null}
      {t("Show more")}
    </Button>
  );
}
