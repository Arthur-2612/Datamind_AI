"use client";

import { usePersistedBoolean } from "@/hooks/use-persisted-boolean";
import { useMediaQuery } from "@/lib/use-media-query";

/** Configurações › Movimento do fundo. Fica salvo no navegador, como o tema. */
export function useMotionPreference() {
  return usePersistedBoolean("dm-motion", true);
}

/** Verdadeiro quando nada deve se mover: escolha da pessoa ou do sistema. */
export function useStill(): boolean {
  const [enabled] = useMotionPreference();
  const reduced = useMediaQuery("(prefers-reduced-motion: reduce)");
  return reduced || !enabled;
}
