"use client";

/**
 * Diz se uma media query do CSS combina com a tela agora, e acompanha mudanças
 * (girar o celular, redimensionar a janela).
 *
 * useSyncExternalStore é o jeito do React de ler um valor que vive fora dele
 * (aqui, o navegador). No servidor não há tela, então a resposta é "false".
 */
import { useSyncExternalStore } from "react";

export function useMediaQuery(query: string): boolean {
  return useSyncExternalStore(
    (onChange) => {
      const list = window.matchMedia(query);
      list.addEventListener("change", onChange);
      return () => list.removeEventListener("change", onChange);
    },
    () => window.matchMedia(query).matches,
    () => false,
  );
}
