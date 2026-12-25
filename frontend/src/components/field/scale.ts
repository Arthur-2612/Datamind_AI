/**
 * Quantas linhas cada quadradinho representa (ADR-0023, item 1).
 *
 * Um dataset pode ter 5 milhões de linhas; o canvas desenha alguns milhares de
 * quadradinhos. A escala sobe em passos redondos (1, 2, 5, 10, 20, 50...),
 * fáceis de ler numa legenda: "1 quadradinho = 100 linhas".
 */
export const MAX_CELLS = 6_000;
export const MAX_CELLS_SMALL_SCREEN = 3_000;

export function rowsPerCell(rows: number, limit: number): number {
  for (let power = 1; ; power *= 10) {
    for (const step of [1, 2, 5]) {
      const rowsEach = step * power;
      if (rows / rowsEach <= limit) return rowsEach;
    }
  }
}

/** Contagem de linhas em quadradinhos. O que existe nunca some: no mínimo um. */
export function toCells(rows: number, rowsEach: number): number {
  return rows <= 0 ? 0 : Math.max(1, Math.round(rows / rowsEach));
}
