/**
 * As formas que mostram dados. Cada função recebe contagens já calculadas pelo
 * servidor (em quadradinhos, veja scale.ts) e devolve onde cada um fica.
 * Nenhuma delas inventa ou recalcula valores.
 */
import { type Cell, type Rect, type Shape, type ShapeSpace } from "./shape";

/** Lado que um quadradinho tem num passo `pitch` da grade, com o vão entre eles. */
const sideOf = (pitch: number) => pitch - (pitch > 5 ? 1.6 : 0.8);

/** Coluna de uma forma vertical: quantos quadradinhos e a cor, de 0 a 1. */
export interface Stack {
  count: number;
  tone: number;
}

/** Uma pilha por faixa, do valor baixo (escuro) ao alto (claro). */
export function toStacks(counts: readonly number[]): Stack[] {
  return counts.map((count, i) => ({
    count,
    tone: counts.length > 1 ? i / (counts.length - 1) : 0.5,
  }));
}

/** O maior passo de grade em que todas as pilhas cabem na altura. */
function fitPitch(height: number, rowsAt: (pitch: number) => number): number {
  for (let pitch = 22; pitch > 2.2; pitch -= 0.2) {
    if (rowsAt(pitch) * pitch <= height) return pitch;
  }
  return 2.2;
}

const tallest = (stacks: readonly Stack[], perRow: number) =>
  Math.ceil(Math.max(...stacks.map((stack) => stack.count), 1) / perRow);

/** Histograma: as pilhas sobem a partir da base. */
export function histogramShape(space: ShapeSpace, stacks: readonly Stack[]): Shape {
  const columnWidth = space.width / Math.max(1, stacks.length);
  const usable = columnWidth - Math.max(space.small ? 2 : 5, columnWidth * 0.05);
  const across = (pitch: number) => Math.max(1, Math.floor(usable / pitch));
  const pitch = fitPitch(space.height, (p) => tallest(stacks, across(p)));
  const perRow = across(pitch);
  const cells: Cell[] = stacks.flatMap(({ count, tone }, column) => {
    const left = column * columnWidth + (columnWidth - perRow * pitch) / 2;
    return Array.from({ length: count }, (_, k) => {
      const row = Math.floor(k / perRow);
      return {
        x: left + ((k % perRow) + 0.5) * pitch,
        y: space.height - (row + 0.5) * pitch,
        size: sideOf(pitch),
        tone,
        delay: row * 7,
      };
    });
  });
  return { cells, sway: 0.32 };
}

/**
 * Reparte `count` inteiros conforme os pesos, sem perder nem criar nenhum: cada
 * parte recebe o piso da sua fatia, e o que sobra vai para as maiores frações.
 */
export function share(count: number, weights: readonly number[]): number[] {
  const total = weights.reduce((sum, weight) => sum + weight, 0);
  const exact = weights.map((w) => (total > 0 ? (w / total) * count : count / weights.length));
  const parts = exact.map(Math.floor);
  const left = count - parts.reduce((sum, part) => sum + part, 0);
  exact
    .map((value, i) => ({ i, rest: value - Math.floor(value) }))
    .sort((a, b) => b.rest - a.rest)
    .slice(0, left)
    .forEach(({ i }) => parts[i]!++);
  return parts;
}

/**
 * Violino: as pilhas espelhadas em volta do meio, uma cor por faixa.
 *
 * Cada faixa tem exatamente a contagem que o servidor mandou. Com `smooth`, o
 * contorno dentro dela é inclinado em direção às vizinhas, como em todo
 * gráfico de violino; a tela avisa que esse contorno é suavizado.
 */
export function violinShape(space: ShapeSpace, stacks: readonly Stack[], smooth = true): Shape {
  const bandWidth = space.width / Math.max(1, stacks.length);
  const usable = bandWidth - (smooth ? 0 : Math.max(4, bandWidth * 0.06));

  /** Quantos quadradinhos cada coluna fina de cada faixa recebe. */
  const layout = (pitch: number) => {
    const across = Math.max(1, Math.floor(usable / pitch));
    return stacks.map(({ count, tone }, band) => {
      // As células vazias não são vizinhas de nenhum valor: ficam retas.
      const valued = smooth && tone <= 1;
      const neighbour = (i: number) => {
        const stack = stacks[i];
        return stack && stack.tone <= 1 ? stack.count : 0;
      };
      const weights = Array.from({ length: across }, (_, k) => {
        if (!valued) return 1;
        const from = (k + 0.5) / across - 0.5;
        const next = neighbour(band + (from < 0 ? -1 : 1));
        return count + (next - count) * Math.abs(from);
      });
      return { tone, heights: share(count, weights) };
    });
  };

  const pitch = fitPitch(space.height, (p) =>
    Math.max(...layout(p).flatMap(({ heights }) => heights), 1),
  );
  const middle = space.height / 2;
  const cells: Cell[] = layout(pitch).flatMap(({ tone, heights }, band) => {
    const left = band * bandWidth + (bandWidth - heights.length * pitch) / 2;
    return heights.flatMap((height, k) =>
      Array.from({ length: height }, (_, row) => ({
        x: left + (k + 0.5) * pitch,
        y: middle + (row - (height - 1) / 2) * pitch,
        size: sideOf(pitch),
        tone,
        delay: Math.abs(row - height / 2) * 9,
      })),
    );
  });
  return { cells, sway: 0.32 };
}

/** Preenche uma área em linhas, da base para cima. Devolve os lugares e o passo usado. */
function block(area: Rect, count: number, largest: number) {
  const pitch = Math.min(
    largest,
    Math.floor(Math.sqrt((area.width * area.height) / Math.max(1, count)) * 4) / 4,
  );
  let size = Math.max(2, pitch);
  // A conta acima supõe área perfeita; se as linhas inteiras não couberem, encolhe.
  while (
    size > 2 &&
    Math.ceil(count / Math.max(1, Math.floor(area.width / size))) * size > area.height
  ) {
    size -= 0.1;
  }
  const perRow = Math.max(1, Math.floor(area.width / size));
  const places = Array.from({ length: count }, (_, k) => ({
    x: area.x + ((k % perRow) + 0.5) * size,
    y: area.y + area.height - (Math.floor(k / perRow) + 0.5) * size,
    across: (k % perRow) / perRow,
  }));
  return { places, pitch: size };
}

/**
 * As linhas do dataset em bloco (área "rows") e, ao lado, as que um detector
 * marcou como incomuns (área "flagged"). A varredura clara só anda enquanto um
 * passo está rodando de verdade no servidor (`working`).
 */
export function rowsShape(
  space: ShapeSpace,
  { usual, flagged, working }: { usual: number; flagged: number; working: boolean },
): Shape {
  const whole = { x: 0, y: 0, width: space.width, height: space.height };
  const rows = block(space.areas["rows"] ?? whole, usual, 11);
  const usualCells = rows.places.map(({ x, y, across }, i) => ({
    across,
    cell: {
      x,
      y,
      size: sideOf(rows.pitch),
      tone: 0.16 + 0.2 * (0.5 + 0.5 * Math.sin(across * 9 + i * 0.0009)),
    } as Cell,
  }));
  const pileArea = space.areas["flagged"];
  const pile = pileArea ? block(pileArea, flagged, 13) : null;
  const pileCells: Cell[] =
    pile?.places.map(({ x, y }) => ({
      x,
      y,
      size: sideOf(pile.pitch),
      tone: 1,
      delay: Math.random() * 700,
    })) ?? [];
  const base = usualCells.map(({ cell }) => cell.tone);
  return {
    cells: [...usualCells.map((u) => u.cell), ...pileCells],
    sway: 0.4,
    live: working,
    ...(working
      ? {
          tick(elapsed: number) {
            const front = ((elapsed / 2100) % 1.25) - 0.1;
            usualCells.forEach(({ across, cell }, i) => {
              const distance = Math.abs(across - front);
              cell.tone = distance < 0.09 ? 0.35 + 0.6 * (1 - distance / 0.09) : base[i]!;
            });
          },
        }
      : {}),
  };
}

export interface ScatterPoint {
  /** De 0 a 1 em cada eixo. */
  x: number;
  y: number;
  tone: number;
}

/** Previsto contra real (área "plot") e, embaixo, as linhas que treinaram (área "training"). */
export function scatterShape(
  space: ShapeSpace,
  points: readonly ScatterPoint[],
  training: number,
): Shape {
  const plot = space.areas["plot"];
  const base = space.areas["training"];
  const cells: Cell[] = plot
    ? points.map(({ x, y, tone }, i) => ({
        x: plot.x + x * plot.width,
        y: plot.y + (1 - y) * plot.height,
        size: space.small ? 3.4 : 5.4,
        tone,
        delay: i * 0.6,
      }))
    : [];
  if (base) {
    const trained = block(base, training, 9);
    for (const { x, y, across } of trained.places) {
      cells.push({ x, y, size: sideOf(trained.pitch), tone: 0.12 + 0.2 * across });
    }
  }
  return { cells, sway: 0.35 };
}

/**
 * Telas sem dados: os quadradinhos assentados no fundo da janela, com dois
 * montes nos cantos, ao lado do menu. É só desenho, sem número nem legenda.
 */
export function restShape(space: ShapeSpace): Shape {
  const { width, height, small } = space;
  // No celular o texto ocupa a largura toda: os soltos ficam só na metade de baixo.
  const spread = small ? 0.5 : 0.92;
  const cells: Cell[] = Array.from({ length: small ? 40 : 200 }, () => ({
    x: Math.random() * width,
    // Assenta: rala em cima, onde fica o texto, e mais densa perto da base.
    y: height * (1 - Math.pow(Math.random(), 2.4) * spread),
    size: 2 + Math.random() * 3,
    tone: Math.random() * 0.22,
  }));
  if (!small) {
    const pitch = 9;
    const rowsAtEdge = 10;
    // Só o espaço ao lado do menu, para não brigar com o texto que rola por cima.
    const beside = (width - Math.min(960, width - 48)) / 2 - 16;
    const reach = Math.max(0, Math.floor(beside / pitch));
    for (const side of [0, 1]) {
      for (let column = 0; column < reach; column++) {
        // A altura cai para dentro da página, com uma ondulação leve.
        const slope = Math.pow(1 - column / reach, 1.7);
        const rows = Math.round(slope * rowsAtEdge + Math.sin(column * 0.7 + side * 2) * 0.8);
        for (let row = 0; row < rows; row++) {
          const inset = (column + 0.5) * pitch;
          cells.push({
            x: side ? width - inset : inset,
            y: height - (row + 0.5) * pitch,
            size: 7.4,
            tone: Math.min(1, 0.08 + (row / rowsAtEdge) * 0.9),
            delay: row * 12,
          });
        }
      }
    }
  }
  return { cells, sway: 1.4 };
}
