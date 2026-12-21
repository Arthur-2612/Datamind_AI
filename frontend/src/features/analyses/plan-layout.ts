/**
 * Posições do grafo do plano (ADR-0017, item 6).
 *
 * Cada passo vai para uma coluna conforme a "profundidade" das dependências:
 * passos que não dependem de ninguém ficam na coluna 0; um passo que depende
 * de outro fica uma coluna depois dele (a maior entre suas dependências).
 * Dentro da coluna, a ordem segue a posição do passo no plano.
 *
 * Os cartões têm tamanho fixo, então as posições são calculadas aqui, sem
 * medir nada na tela. Isso deixa o desenho previsível e fácil de testar.
 */

export const NODE_WIDTH = 224;
export const NODE_HEIGHT = 76;
export const COLUMN_GAP = 56;
export const ROW_GAP = 16;

export interface PlanStep {
  key: string;
  position: number;
  depends_on: string[];
}

export interface PlacedStep<T extends PlanStep> {
  step: T;
  column: number;
  row: number;
  x: number;
  y: number;
}

export interface PlanEdge {
  from: string;
  to: string;
  /** Caminho SVG (curva) do lado direito da dependência ao lado esquerdo do passo. */
  path: string;
}

export interface PlanLayout<T extends PlanStep> {
  nodes: PlacedStep<T>[];
  edges: PlanEdge[];
  width: number;
  height: number;
}

export function layoutPlan<T extends PlanStep>(steps: readonly T[]): PlanLayout<T> {
  const byKey = new Map(steps.map((step) => [step.key, step]));
  const depth = new Map<string, number>();

  // Profundidade com memória. "visiting" protege contra um ciclo (o backend
  // já recusa planos com ciclo, mas a tela não deve travar se um aparecer).
  const visiting = new Set<string>();
  function depthOf(key: string): number {
    const known = depth.get(key);
    if (known !== undefined) return known;
    const step = byKey.get(key);
    if (!step || visiting.has(key)) return 0;
    visiting.add(key);
    const parents = step.depends_on.filter((parent) => byKey.has(parent));
    const value = parents.length === 0 ? 0 : 1 + Math.max(...parents.map(depthOf));
    visiting.delete(key);
    depth.set(key, value);
    return value;
  }

  const sorted = [...steps].sort((a, b) => a.position - b.position);
  const rowsUsed = new Map<number, number>();
  const nodes = sorted.map((step) => {
    const column = depthOf(step.key);
    const row = rowsUsed.get(column) ?? 0;
    rowsUsed.set(column, row + 1);
    return {
      step,
      column,
      row,
      x: column * (NODE_WIDTH + COLUMN_GAP),
      y: row * (NODE_HEIGHT + ROW_GAP),
    };
  });

  const placed = new Map(nodes.map((node) => [node.step.key, node]));
  const edges: PlanEdge[] = [];
  for (const node of nodes) {
    for (const parentKey of node.step.depends_on) {
      const parent = placed.get(parentKey);
      if (!parent) continue;
      const x1 = parent.x + NODE_WIDTH;
      const y1 = parent.y + NODE_HEIGHT / 2;
      const x2 = node.x;
      const y2 = node.y + NODE_HEIGHT / 2;
      const bend = (x2 - x1) / 2;
      edges.push({
        from: parentKey,
        to: node.step.key,
        path: `M ${x1} ${y1} C ${x1 + bend} ${y1}, ${x2 - bend} ${y2}, ${x2} ${y2}`,
      });
    }
  }

  const columns = Math.max(0, ...nodes.map((node) => node.column + 1));
  const rows = Math.max(0, ...rowsUsed.values());
  return {
    nodes,
    edges,
    width: columns > 0 ? columns * NODE_WIDTH + (columns - 1) * COLUMN_GAP : 0,
    height: rows > 0 ? rows * NODE_HEIGHT + (rows - 1) * ROW_GAP : 0,
  };
}
