"use client";

import { useSyncExternalStore } from "react";

const never = () => () => {};

/**
 * Falso enquanto o React "ativa" (hidrata) o HTML que veio do servidor, e
 * verdadeiro logo depois. Nesse primeiro momento o componente precisa desenhar
 * exatamente o que o servidor desenhou; senão o React joga o HTML fora.
 */
export function useHydrated(): boolean {
  return useSyncExternalStore(
    never,
    () => true,
    () => false,
  );
}
