"use client";

import { useEffect } from "react";

/**
 * Faz o brilho dos cartões `.spotlight` seguir o ponteiro (ver globals.css).
 *
 * Em vez de cada cartão ouvir o mouse, há um único ouvinte no documento: ele
 * acha o cartão sob o ponteiro e grava a posição relativa nas variáveis
 * --spot-x e --spot-y. O requestAnimationFrame junta vários movimentos num
 * só quadro, para não recalcular mais vezes do que a tela consegue mostrar.
 */
export function SpotlightTracker() {
  useEffect(() => {
    let frame = 0;
    let last: PointerEvent | null = null;

    function update() {
      frame = 0;
      if (!last || !(last.target instanceof Element)) return;
      const card = last.target.closest<HTMLElement>(".spotlight");
      if (!card) return;
      const box = card.getBoundingClientRect();
      card.style.setProperty("--spot-x", `${last.clientX - box.left}px`);
      card.style.setProperty("--spot-y", `${last.clientY - box.top}px`);
    }

    function onMove(event: PointerEvent) {
      // Só ponteiros que "pairam" (mouse, caneta); no toque não há hover.
      if (event.pointerType === "touch") return;
      last = event;
      if (!frame) frame = requestAnimationFrame(update);
    }

    document.addEventListener("pointermove", onMove, { passive: true });
    return () => {
      document.removeEventListener("pointermove", onMove);
      if (frame) cancelAnimationFrame(frame);
    };
  }, []);

  return null;
}
