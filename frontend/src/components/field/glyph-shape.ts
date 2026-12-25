/**
 * Cinco figuras de 32 x 32 quadradinhos, uma por especialista: a grade com uma
 * falha (engenheiro de dados), as barras (analista), o sino (estatístico), o
 * bloco que escapa (anomalias) e a reta entre os pontos (engenheiro de ML).
 * São desenhos, não dados.
 */
import { INK, type Cell, type Shape, type ShapeSpace } from "./shape";

const GRID = 32;

/** Tamanho (0 a 1) e deslocamento, em casas da grade, do quadradinho [coluna, linha]. */
type Glyph = (column: number, row: number) => { size: number; dx?: number; dy?: number };

const inBar = (row: number, height: number) => GRID - 1 - row < height;

const GLYPHS: Record<string, Glyph> = {
  data_engineer: (c, r) => {
    if (c % 8 > 5 || r % 8 > 5) return { size: 0 };
    const missing = Math.floor(c / 8) === 2 && Math.floor(r / 8) === 1;
    return { size: missing ? 0.26 : 0.82 };
  },
  data_analyst: (c, r) => {
    const height = [9, 17, 29, 24, 13, 6][Math.floor(c / 5.34)] ?? 0;
    if (c % 5.34 > 4.2) return { size: 0 };
    return { size: inBar(r, height) ? 0.82 : 0.16 };
  },
  statistician: (c, r) => {
    const height = 30 * Math.exp(-(((c - 15.5) / 7.2) ** 2));
    if (!inBar(r, height)) return { size: 0.16 };
    return { size: Math.abs(c - 15.5) > 8.6 ? 0.42 : 0.84 };
  },
  anomaly_detector: (c, r) => {
    if (c >= 22 && c < 30 && r < 8) return { size: 1, dx: 2, dy: -1.5 };
    if (c >= 22 && r < 8) return { size: 0 };
    return { size: c % 4 < 3 && r % 4 < 3 ? 0.62 : 0 };
  },
  ml_engineer: (c, r) => {
    const offset = r - (27 - c * 0.8);
    if (Math.abs(offset) < 1.1) return { size: 1 };
    // Espalhamento fixo: a mesma conta dá sempre o mesmo ponto.
    const noise = Math.abs(Math.sin(c * 127.1 + r * 311.7) * 43758.5) % 1;
    return { size: noise < 0.3 && Math.abs(offset) > 2.4 ? 0.6 : 0 };
  },
};

/** `agents` diz a ordem na tela; cada um tem uma área com o próprio nome. */
export function glyphShape(
  space: ShapeSpace,
  agents: readonly { name: string; ink: "light" | "dark" }[],
): Shape {
  const cells: Cell[] = [];
  for (const { name, ink } of agents) {
    const area = space.areas[name];
    const glyph = GLYPHS[name];
    if (!area || !glyph) continue;
    const pitch = area.width / GRID;
    let order = 0;
    for (let row = 0; row < GRID; row++) {
      for (let column = 0; column < GRID; column++) {
        const { size, dx = 0, dy = 0 } = glyph(column, row);
        if (size === 0) continue;
        cells.push({
          x: area.x + (column + 0.5 + dx) * pitch,
          y: area.y + (row + 0.5 + dy) * pitch,
          size: size * pitch,
          tone: INK[ink],
          delay: order++ * 0.4,
        });
      }
    }
  }
  return { cells, sway: 0.3 };
}
