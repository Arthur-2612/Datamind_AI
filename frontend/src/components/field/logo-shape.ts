/**
 * O "D" do logo feito de quadradinhos, na mesma geometria do logo.tsx (uma
 * caixa de 40 x 40). Tudo aqui é conta: não depende da tela, e por isso é testável.
 */
import { INK, type Cell, type Shape, type ShapeSpace } from "./shape";

type Point = readonly [number, number];

/** Pontos de uma curva cúbica de Bézier (a mesma do atributo `d` do SVG). */
function curve(a: Point, b: Point, c: Point, d: Point): Point[] {
  return Array.from({ length: 25 }, (_, i) => {
    const t = i / 24;
    const u = 1 - t;
    const at = (k: 0 | 1) =>
      u * u * u * a[k] + 3 * u * u * t * b[k] + 3 * u * t * t * c[k] + t * t * t * d[k];
    return [at(0), at(1)] as const;
  });
}

const ARC: Point[] = [
  [19, 6],
  ...curve([22.5, 6], [30.5, 6], [36, 12.3], [36, 20]),
  ...curve([36, 20], [36, 27.7], [30.5, 34], [22.5, 34]),
  [14, 34],
];
const CHART_LINE: Point[] = [
  [12, 27.5],
  [17.5, 21],
  [22, 24.5],
  [28, 15.5],
];
/** Os cinco quadradinhos soltos: x, y e lado. */
const LOOSE = [
  [11, 6, 5],
  [5, 9, 4],
  [11, 14, 4],
  [2, 17, 3],
  [7, 21, 3.5],
] as const;

function distanceToPath([px, py]: Point, path: Point[]): number {
  let nearest = Infinity;
  for (let i = 1; i < path.length; i++) {
    const [ax, ay] = path[i - 1]!;
    const [bx, by] = path[i]!;
    const [dx, dy] = [bx - ax, by - ay];
    const t = Math.max(
      0,
      Math.min(1, ((px - ax) * dx + (py - ay) * dy) / (dx * dx + dy * dy || 1)),
    );
    nearest = Math.min(nearest, Math.hypot(px - ax - t * dx, py - ay - t * dy));
  }
  return nearest;
}

export interface LogoCell {
  /** De 0 a 1 dentro da caixa do logo. */
  x: number;
  y: number;
  part: "loose" | "arc" | "line";
  /** Onde fica ao longo do desenho, de 0 (começo) a 1 (fim); ordena a animação. */
  along: number;
}

/** Percorre uma grade e guarda só os quadradinhos que caem em cima do desenho. */
export function logoCells(perSide: number, withLine: boolean): LogoCell[] {
  const cells: LogoCell[] = [];
  for (let column = 0; column < perSide; column++) {
    for (let row = 0; row < perSide; row++) {
      const x = ((column + 0.5) / perSide) * 40;
      const y = ((row + 0.5) / perSide) * 40;
      const at = { x: x / 40, y: y / 40 };
      if (
        withLine &&
        (distanceToPath([x, y], CHART_LINE) < 1.1 ||
          CHART_LINE.slice(1).some(([cx, cy]) => Math.hypot(cx - x, cy - y) < 2.1))
      ) {
        cells.push({ ...at, part: "line", along: (x - 12) / 16 });
      } else if (distanceToPath([x, y], ARC) < 2.3) {
        const angle = (Math.atan2(y - 20, x - 20) + 1.75) / 3.7;
        cells.push({ ...at, part: "arc", along: Math.max(0, Math.min(1, angle)) });
      } else if (LOOSE.some(([lx, ly, s]) => x > lx && x < lx + s && y > ly && y < ly + s)) {
        cells.push({ ...at, part: "loose", along: (x - 16) / 40 });
      }
    }
  }
  return cells;
}

const TURN = Math.PI * 2;
/** Sorteio em sino, entre -1 e 1 na maior parte das vezes. */
const bell = () => (Math.random() + Math.random() + Math.random() + Math.random() - 2) / 1.15;

/**
 * Quadradinhos soltos que entram pela borda esquerda da janela e vão pousar num
 * dos cinco quadradinhos do logo. Ao chegar, recomeçam do lado de fora.
 */
function incoming(
  space: ShapeSpace,
  count: number,
  targets: number[],
  spread: number,
  rate: number,
  /** Vêm só por baixo, para não passar por trás de um texto que fica em cima. */
  below = false,
) {
  const start = -space.left - 40;
  return Array.from({ length: count }, () => {
    const [lx, ly, side] = LOOSE[targets[Math.floor(Math.random() * targets.length)]!]!;
    const endX = ((lx + Math.random() * side * 0.8) / 40) * space.width;
    const endY = ((ly + Math.random() * side) / 40) * space.width;
    const offset = Math.random();
    const drift = below ? 60 + Math.abs(bell()) * spread : bell() * spread;
    const cell: Cell = {
      x: start,
      y: endY + drift,
      size: 1.6 + Math.random() * (space.small ? 2 : 3.8),
      tone: Math.random() * 0.4,
    };
    let previous = offset;
    const move = (elapsed: number) => {
      const progress = (offset + elapsed * rate) % 1;
      const travelled = 1 - Math.pow(1 - progress, 1.22);
      cell.x = start + (endX - start) * travelled;
      cell.y = endY + drift * Math.pow(1 - travelled, 1.1);
      if (progress < previous) cell.jump = true;
      previous = progress;
    };
    move(0);
    return { cell, move };
  });
}

/**
 * Carregamento: dados soltos entram pela esquerda, montam o "D", a linha do
 * gráfico é traçada por último e fileiras organizadas saem pela direita. Os
 * tempos cabem em 1,8 s, o mínimo que a tela fica no ar (loading-screen.tsx).
 */
export function loadingShape(space: ShapeSpace): Shape {
  const pitch = space.small ? 4.4 : 5.6;
  const logo = logoCells(Math.round(space.width / pitch), true).map((part) => ({
    part,
    cell: {
      x: part.x * space.width,
      y: part.y * space.width,
      size: pitch - 1.2,
      tone: part.part === "line" ? INK.text : 0.5,
      delay: part.part === "line" ? 950 + part.along * 380 : 60 + (part.along + 0.4) * 560,
    } satisfies Cell as Cell,
  }));

  const lanes = space.small ? 5 : 7;
  const lanePitch = space.small ? 7 : 11;
  const exitX = space.width * 0.97;
  const toEdge = space.windowWidth - space.left - exitX;
  const perLane = Math.min(150, Math.ceil((toEdge + 20) / lanePitch));
  const outgoing = Array.from({ length: perLane * lanes }, (_, k) => {
    const lane = k % lanes;
    const index = Math.floor(k / lanes);
    const y = space.width / 2 + (lane - (lanes - 1) / 2) * lanePitch;
    const cell: Cell = { x: exitX, y, size: 0, tone: 0.95 };
    let previous = 0;
    const move = (elapsed: number) => {
      const travelled = (index * lanePitch + elapsed * 0.07) % (perLane * lanePitch);
      cell.x = exitX + travelled;
      // As fileiras só aparecem depois que a linha do gráfico terminou.
      const born = elapsed - 1350 - travelled * 0.45;
      cell.size = born > 0 ? Math.min(lanePitch - 4, travelled * 0.12) : 0;
      cell.tone = 0.98 - 0.35 * Math.min(1, travelled / Math.max(1, toEdge));
      if (travelled < previous) cell.jump = true;
      previous = travelled;
    };
    move(0);
    return { cell, move };
  });

  const loose = incoming(
    space,
    space.small ? 260 : 700,
    [1, 1, 3, 3, 4, 4, 0, 2],
    space.windowHeight * 0.42,
    0.00009,
  );
  return {
    cells: [
      ...logo.map((l) => l.cell),
      ...outgoing.map((o) => o.cell),
      ...loose.map((l) => l.cell),
    ],
    sway: 0.45,
    speed: 1.3,
    tick(elapsed) {
      for (const { part, cell } of logo) {
        if (part.part !== "line")
          cell.tone = 0.5 + 0.5 * Math.sin(TURN * (part.along * 0.8 - elapsed / 2600));
      }
      for (const { move } of outgoing) move(elapsed);
      for (const { move } of loose) move(elapsed);
    },
  };
}

/** Telas de entrada: o "D" gigante com o formulário dentro. No celular, menor e com a linha. */
export function entranceShape(space: ShapeSpace): Shape {
  const compact = space.width < 400;
  const pitch = compact ? 4.2 : Math.max(7, space.width / 92);
  const logo = logoCells(Math.round(space.width / pitch), compact).map((part) => ({
    part,
    cell: {
      x: part.x * space.width,
      y: part.y * space.width,
      size: pitch - (compact ? 1 : 2),
      tone: part.part === "line" ? INK.text : 0.5,
      delay: (part.along + 0.4) * 500,
    } satisfies Cell as Cell,
  }));
  const loose = compact
    ? incoming(space, 160, [1, 3, 4], 60, 0.00004)
    : incoming(space, 900, [4], 260, 0.00003, true);
  return {
    cells: [...logo.map((l) => l.cell), ...loose.map((l) => l.cell)],
    sway: 1,
    tick(elapsed) {
      for (const { part, cell } of logo) {
        if (part.part !== "line")
          cell.tone = 0.52 + 0.48 * Math.sin(TURN * (part.along * 0.7 - elapsed / 5200) + 0.4);
      }
      for (const { move } of loose) move(elapsed);
    },
  };
}
