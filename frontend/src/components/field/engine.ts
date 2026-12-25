/**
 * O motor do campo: física e desenho dos quadradinhos num <canvas> 2D.
 *
 * Cada quadradinho é uma mola presa ao seu lugar na forma atual. Trocar de
 * forma só troca os lugares: ninguém é criado nem apagado, por isso os mesmos
 * quadradinhos que eram um histograma viram o logo.
 *
 * Não há React aqui. As posições ficam em Float32Array (listas de números
 * compactas), que o navegador percorre rápido o bastante para 6.000 molas a
 * 60 quadros por segundo.
 */
import { INK, type Cell, type Shape } from "./shape";

/** Sem ação da pessoa, o fundo para depois deste tempo (WCAG 2.2.2). */
export const REST_AFTER_MS = 5_000;
const FRAME_MS = 1000 / 60;
const RIPPLE_MS = 1_500;

export interface FieldColors {
  /** Dez degraus, do valor baixo ao alto. */
  ramp: string[];
  text: string;
  light: string;
  dark: string;
}

interface Ripple {
  x: number;
  y: number;
  start: number;
  power: number;
}

export class Field {
  private readonly context: CanvasRenderingContext2D;
  private readonly x: Float32Array;
  private readonly y: Float32Array;
  private readonly vx: Float32Array;
  private readonly vy: Float32Array;
  private readonly size: Float32Array;
  private readonly tone: Float32Array;
  private readonly phase: Float32Array;

  private width = 0;
  private height = 0;
  private colors: FieldColors | null = null;
  private shape: Shape = { cells: [] };
  private originX = 0;
  private originY = 0;
  private shapeStart = 0;

  private pointer: { x: number; y: number } | null = null;
  private ripples: Ripple[] = [];

  /** Relógio próprio, em passos fixos: a física não muda com a taxa da tela. */
  private clock = 0;
  private lastFrame = 0;
  private awakeUntil = 0;
  private frame = 0;
  private still = false;

  constructor(
    private readonly canvas: HTMLCanvasElement,
    context: CanvasRenderingContext2D,
    private readonly capacity: number,
  ) {
    this.context = context;
    const list = () => new Float32Array(capacity);
    [this.x, this.y, this.vx, this.vy] = [list(), list(), list(), list()];
    [this.size, this.tone, this.phase] = [list(), list(), list()];
  }

  /** Ajusta o canvas à janela. Na primeira vez, espalha todos logo abaixo dela. */
  resize(width: number, height: number, pixelRatio: number): void {
    const first = this.width === 0;
    this.width = width;
    this.height = height;
    const ratio = Math.min(2, pixelRatio || 1);
    this.canvas.width = Math.round(width * ratio);
    this.canvas.height = Math.round(height * ratio);
    this.context.setTransform(ratio, 0, 0, ratio, 0, 0);
    if (first) {
      for (let i = 0; i < this.capacity; i++) {
        this.x[i] = Math.random() * width;
        this.y[i] = height + 20 + Math.random() * 120;
        this.tone[i] = Math.random() * 0.5;
        this.phase[i] = Math.random() * Math.PI * 2;
      }
    }
  }

  setColors(colors: FieldColors): void {
    this.colors = colors;
    this.wake();
  }

  /** Movimento desligado: as formas aparecem prontas e paradas. */
  setStill(still: boolean): void {
    this.still = still;
    this.wake();
  }

  setShape(shape: Shape, left: number, top: number): void {
    this.shape = shape;
    this.originX = left;
    this.originY = top;
    this.shapeStart = this.clock;
    this.wake();
  }

  /** A página rolou: a forma e os quadradinhos andam juntos, sem mola. */
  moveTo(left: number, top: number): void {
    const dx = left - this.originX;
    const dy = top - this.originY;
    if (dx === 0 && dy === 0) return;
    this.originX = left;
    this.originY = top;
    const count = Math.min(this.shape.cells.length, this.capacity);
    for (let i = 0; i < count; i++) {
      this.x[i]! += dx;
      this.y[i]! += dy;
    }
    this.wake();
  }

  setPointer(position: { x: number; y: number } | null): void {
    this.pointer = position;
    if (position && !this.still) this.wake();
  }

  /** Uma onda que parte de um ponto: clique ou tecla digitada. */
  ripple(x: number, y: number, power: number): void {
    if (this.still) return;
    this.ripples.push({ x, y, start: this.clock, power });
    this.wake();
  }

  destroy(): void {
    cancelAnimationFrame(this.frame);
    this.frame = -1;
  }

  /** Qualquer ação acorda o campo por mais alguns segundos. */
  private wake(): void {
    if (this.frame === -1 || this.width === 0) return;
    if (this.still) {
      this.snap();
      this.draw();
      return;
    }
    this.awakeUntil = this.clock + REST_AFTER_MS;
    if (this.frame === 0) {
      this.lastFrame = performance.now();
      this.frame = requestAnimationFrame(this.loop);
    }
  }

  private readonly loop = (time: number): void => {
    // Numa tela lenta damos até 3 passos por quadro, para o tempo não arrastar.
    const steps = Math.min(3, Math.max(1, Math.round((time - this.lastFrame) / FRAME_MS)));
    this.lastFrame = time;
    for (let i = 0; i < steps; i++) this.step();
    this.draw();
    const resting = this.clock > this.awakeUntil && !this.shape.live;
    this.frame = resting ? 0 : requestAnimationFrame(this.loop);
  };

  private step(): void {
    this.clock += FRAME_MS;
    const { cells, tick, sway = 0.6, speed = 1 } = this.shape;
    const age = this.clock - this.shapeStart;
    tick?.(age);
    this.ripples = this.ripples.filter((r) => this.clock - r.start < RIPPLE_MS);

    const reach = this.width < 768 ? 70 : 120;
    const { x, y, vx, vy, size, tone, phase, clock, pointer } = this;
    const used = Math.min(cells.length, this.capacity);

    for (let i = 0; i < this.capacity; i++) {
      const cell = i < used ? cells[i]! : null;
      // Quem sobra na forma nova encolhe e cai; parado e invisível, nem é calculado.
      if (!cell) {
        if (size[i]! < 0.05) continue;
        size[i]! *= 0.88;
        vy[i] = (vy[i]! + 0.35) * 0.95;
        y[i]! += vy[i]!;
        continue;
      }

      const targetX = this.originX + cell.x;
      const targetY = this.originY + cell.y;
      if (cell.jump) {
        cell.jump = false;
        x[i] = targetX;
        y[i] = targetY;
        vx[i] = vy[i] = 0;
        size[i] = 0;
      }

      const started = age > (cell.delay ?? 0);
      const pull = started ? 0.034 * speed : 0.0025;
      let ax = (targetX + Math.sin(clock * 0.0007 + phase[i]!) * sway - x[i]!) * pull;
      let ay = (targetY + Math.cos(clock * 0.0009 + phase[i]! * 1.7) * sway - y[i]!) * pull;
      let swell = 0;

      if (pointer) {
        const dx = x[i]! - pointer.x;
        const dy = y[i]! - pointer.y;
        const squared = dx * dx + dy * dy;
        if (squared < reach * reach) {
          // Perto do ponteiro: empurra para fora e gira um pouco em volta dele.
          const distance = Math.sqrt(squared) || 1;
          const force = 1 - distance / reach;
          ax += (dx / distance) * force * force * 3.1 - (dy / distance) * force * 0.35;
          ay += (dy / distance) * force * force * 3.1 + (dx / distance) * force * 0.35;
          swell = force * 0.9;
        }
      }
      for (const ripple of this.ripples) {
        const dx = x[i]! - ripple.x;
        const dy = y[i]! - ripple.y;
        const distance = Math.hypot(dx, dy) || 1;
        const elapsed = clock - ripple.start;
        const fromCrest = Math.abs(distance - elapsed * 0.62);
        if (fromCrest < 46) {
          const force = (1 - fromCrest / 46) * ripple.power * (1 - elapsed / RIPPLE_MS);
          ax += (dx / distance) * force;
          ay += (dy / distance) * force;
        }
      }

      vx[i] = (vx[i]! + ax) * 0.83;
      vy[i] = (vy[i]! + ay) * 0.83;
      x[i]! += vx[i]!;
      y[i]! += vy[i]!;
      size[i]! += (cell.size * (1 + swell) - size[i]!) * 0.12;
      // A tinta fixa só entra na chegada: em viagem, todos têm cor da escala.
      const arrived = Math.abs(targetX - x[i]!) + Math.abs(targetY - y[i]!) < 60;
      if (cell.tone > 1) tone[i] = arrived ? cell.tone : Math.min(tone[i]!, 1);
      else tone[i] = tone[i]! > 1 ? cell.tone : tone[i]! + (cell.tone - tone[i]!) * 0.09;
    }
  }

  /** Todos direto no lugar final, sem animação. */
  private snap(): void {
    const { cells, tick } = this.shape;
    // As formas com movimento próprio são mostradas num instante já completo.
    tick?.(REST_AFTER_MS);
    const used = Math.min(cells.length, this.capacity);
    for (let i = 0; i < this.capacity; i++) {
      const cell = i < used ? cells[i]! : null;
      this.vx[i] = this.vy[i] = 0;
      this.size[i] = cell ? cell.size : 0;
      if (!cell) continue;
      this.x[i] = this.originX + cell.x;
      this.y[i] = this.originY + cell.y;
      this.tone[i] = cell.tone;
    }
  }

  private draw(): void {
    const { context, colors, width, height } = this;
    context.clearRect(0, 0, width, height);
    if (!colors) return;
    // Trocar de cor é a parte cara do canvas: juntamos os quadradinhos por cor.
    const inks = [...colors.ramp, colors.text, colors.light, colors.dark];
    const groups: number[][] = inks.map(() => []);
    for (let i = 0; i < this.capacity; i++) {
      const side = this.size[i]!;
      const cx = this.x[i]!;
      const cy = this.y[i]!;
      if (side < 0.35 || cx < -12 || cx > width + 12 || cy < -12 || cy > height + 12) continue;
      groups[inkIndex(this.tone[i]!)]!.push(i);
    }
    groups.forEach((group, ink) => {
      if (group.length === 0) return;
      context.fillStyle = inks[ink]!;
      for (const i of group) {
        const side = this.size[i]!;
        context.fillRect(this.x[i]! - side / 2, this.y[i]! - side / 2, side, side);
      }
    });
  }
}

/** Posição da cor na lista de tintas: 0 a 9 na escala, depois texto, claro e escuro. */
export function inkIndex(tone: Cell["tone"]): number {
  if (tone >= INK.dark) return 12;
  if (tone >= INK.light) return 11;
  if (tone >= INK.text) return 10;
  return Math.max(0, Math.min(9, Math.floor(tone * 9.999)));
}
