/**
 * O vocabulário do campo. Uma "forma" é a lista dos lugares para onde os
 * quadradinhos vão; o motor (engine.ts) cuida de levá-los até lá.
 */

/** Um quadradinho: posição do centro (relativa à caixa da forma), lado e cor. */
export interface Cell {
  x: number;
  y: number;
  size: number;
  /** De 0 a 1 na escala de cores, ou uma das tintas fixas de `INK`. */
  tone: number;
  /** Espera, em ms, antes de sair do lugar. */
  delay?: number;
  /** Aparece direto no lugar, sem viajar (usado por quem dá a volta na tela). */
  jump?: boolean;
}

/** Tintas fora da escala: a cor do texto, e claro e escuro que não mudam com o tema. */
export const INK = { text: 2, light: 3, dark: 4 } as const;

export interface Rect {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface Shape {
  cells: Cell[];
  /** Movimento próprio, chamado a cada quadro com o tempo desde o início (ms). */
  tick?: (elapsed: number) => void;
  /** Continua viva sem ação da pessoa (só enquanto uma análise roda de verdade). */
  live?: boolean;
  /** Quanto cada quadradinho balança no lugar, em px. */
  sway?: number;
  /** Rapidez para chegar ao lugar; 1 é o normal. */
  speed?: number;
}

export interface ShapeSpace {
  width: number;
  height: number;
  /** Partes da caixa marcadas com `data-area="nome"`, em coordenadas da caixa. */
  areas: Record<string, Rect>;
  small: boolean;
  /** Onde a caixa está na janela; só as formas que entram pela borda usam. */
  left: number;
  top: number;
  windowWidth: number;
  windowHeight: number;
}

export type ShapeMaker = (space: ShapeSpace) => Shape;
