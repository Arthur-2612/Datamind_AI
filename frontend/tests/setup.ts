import "@testing-library/jest-dom/vitest";
import { cleanup } from "@testing-library/react";
import { afterEach } from "vitest";

// O jsdom não desenha: sem canvas, o fundo do site simplesmente não aparece.
HTMLCanvasElement.prototype.getContext = () => null;

// O jsdom também não tem matchMedia. Nos testes, "reduzir movimento" fica
// ligado: nada espera animação. Um teste que precise de outra resposta
// substitui window.matchMedia.
window.matchMedia ??= (query: string) =>
  ({
    matches: query.includes("prefers-reduced-motion"),
    media: query,
    addEventListener: () => {},
    removeEventListener: () => {},
  }) as unknown as MediaQueryList;

afterEach(() => {
  cleanup();
});
