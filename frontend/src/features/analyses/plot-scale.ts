/**
 * A escala do desenho "previsto contra real": a mesma nos dois eixos, para que
 * a diagonal signifique "o modelo acertou".
 */
export interface PlotScale {
  /** De 0 a 1 ao longo do eixo. */
  position: (value: number) => number;
  ticks: number[];
  /**
   * Escala de raiz: espalha os valores pequenos. Usada quando poucos valores
   * enormes espremeriam todos os outros num canto; a tela avisa quando é o caso.
   */
  root: boolean;
}

const signedRoot = (value: number) => Math.sign(value) * Math.sqrt(Math.abs(value));

function median(values: readonly number[]): number {
  const sorted = [...values].sort((a, b) => a - b);
  return sorted[Math.floor(sorted.length / 2)] ?? 0;
}

/** O menor passo "redondo" (1, 2 ou 5 vezes uma potência de 10) que não passa de cinco marcas. */
function roundStep(range: number): number {
  const power = 10 ** Math.floor(Math.log10(range / 5));
  return [1, 2, 5, 10].map((n) => n * power).find((step) => range / step <= 5) ?? range;
}

/** Marcas redondas com distância mínima entre elas, começando do zero. */
function rootTicks(max: number, position: (value: number) => number): number[] {
  const ticks = [0];
  for (let power = 10 ** Math.floor(Math.log10(max) - 3); power <= max; power *= 10) {
    for (const step of [1, 2, 5]) {
      const value = step * power;
      if (value <= max && position(value) - position(ticks.at(-1)!) >= 0.12) ticks.push(value);
    }
  }
  return ticks;
}

export function plotScale(actual: readonly number[], predicted: readonly number[]): PlotScale {
  const all = [...actual, ...predicted];
  let low = all.reduce((a, b) => Math.min(a, b), Infinity);
  let high = all.reduce((a, b) => Math.max(a, b), -Infinity);
  if (!(high > low)) {
    // Todos iguais (ou nenhum ponto): abre um intervalo em volta do valor.
    const center = Number.isFinite(low) ? low : 0;
    low = center - 1;
    high = center + 1;
  }
  const positive = actual.every((value) => value >= 0);
  const root = positive && high > 4 * median(actual) && median(actual) > 0;
  if (positive) low = Math.min(low, 0);

  const place = root ? signedRoot : (value: number) => value;
  const from = place(low);
  const span = place(high) - from;
  const position = (value: number) => (place(value) - from) / span;
  if (root) return { position, root, ticks: rootTicks(high, position) };

  const step = roundStep(high - low);
  const first = Math.ceil(low / step);
  const ticks = Array.from({ length: Math.floor(high / step) - first + 1 }, (_, i) =>
    // 3 * 0.1 daria 0.30000000000000004 na tela.
    Number(((first + i) * step).toPrecision(12)),
  );
  return { position, root, ticks };
}
