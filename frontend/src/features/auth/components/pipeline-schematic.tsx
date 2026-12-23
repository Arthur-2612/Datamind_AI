"use client";

import { useI18n } from "@/i18n";
import type { MessageKey } from "@/i18n";
/**
 * The agent pipeline a full analysis runs through, drawn from
 * docs/agents/agent-architecture.md. Product information, not decoration:
 * specialists call Python tools, so every number in a result is computed.
 *
 * Ao abrir a página, uma linha na cor de destaque percorre uma vez o caminho da pergunta
 * até o relatório e acende cada etapa quando passa por ela. Para quem pede
 * menos movimento, o desenho já aparece pronto (veja globals.css).
 */
const NODE_H = 34;

interface Node {
  label: MessageKey;
  x: number;
  y: number;
  w: number;
  /** Momento (0 a 1) em que a linha chega à etapa; sem valor, ela não passa ali. */
  litAt?: number;
}

const SPECIALISTS: Node[] = [
  { label: "Data analyst", x: 2, y: 216, w: 118 },
  { label: "Statistician", x: 130, y: 216, w: 118 },
  { label: "Anomaly detection", x: 258, y: 216, w: 118, litAt: 0.6 },
  { label: "ML engineer", x: 386, y: 216, w: 118 },
];

const NODES: Node[] = [
  { label: "Your question", x: 193, y: 8, w: 130, litAt: 0 },
  { label: "Orchestrator", x: 193, y: 72, w: 130, litAt: 0.14 },
  { label: "Data engineer", x: 193, y: 136, w: 130, litAt: 0.32 },
  ...SPECIALISTS,
  { label: "Visualization", x: 193, y: 296, w: 130, litAt: 0.84 },
  { label: "Report", x: 193, y: 360, w: 130, litAt: 1 },
];

const CX = 258;
const centerOf = (n: Node) => n.x + n.w / 2;

const EDGES = [
  `M${CX} 42V72`,
  `M${CX} 106V136`,
  ...SPECIALISTS.map((s) => `M${CX} 170C${CX} 192 ${centerOf(s)} 192 ${centerOf(s)} 216`),
  ...SPECIALISTS.map((s) => `M${centerOf(s)} 250C${centerOf(s)} 272 ${CX} 272 ${CX} 296`),
  `M${CX} 330V360`,
];

// Um percurso da pergunta ao relatório, passando por um especialista.
const SPECIALIST_X = centerOf(SPECIALISTS[2]!);
const TRACE = `M${CX} 25V170C${CX} 192 ${SPECIALIST_X} 192 ${SPECIALIST_X} 216V250C${SPECIALIST_X} 272 ${CX} 272 ${CX} 296V377`;

/** Quando a animação começa e quanto dura (em segundos). */
const TRACE_DELAY = 0.9;
const TRACE_DURATION = 2.6;

export function PipelineSchematic() {
  const { t } = useI18n();
  return (
    <svg
      viewBox="0 0 506 400"
      role="img"
      aria-labelledby="pipeline-title"
      className="pipeline w-full overflow-visible"
    >
      <title id="pipeline-title">
        {t(
          "Your question goes to the orchestrator, which plans the work. A data engineer prepares the dataset; a data analyst, statistician, anomaly detection and ML engineer agents run Python tools on it; results become visualizations and a report.",
        )}
      </title>
      <g fill="none" className="stroke-border-strong" strokeWidth="1.25">
        {EDGES.map((d) => (
          <path key={d} d={d} />
        ))}
      </g>
      <path
        d={TRACE}
        pathLength={1}
        fill="none"
        strokeWidth="2"
        strokeLinecap="round"
        className="pipeline-trace stroke-primary"
        style={{
          animationDelay: `${TRACE_DELAY}s`,
          animationDuration: `${TRACE_DURATION}s`,
        }}
      />
      {NODES.map((node, index) => {
        const lit = node.litAt !== undefined;
        const litDelay = lit ? TRACE_DELAY + node.litAt! * TRACE_DURATION : 0;
        return (
          <g
            key={node.label}
            className="pipeline-node"
            // As etapas aparecem de cima para baixo antes de a linha passar.
            style={{ animationDelay: `${0.05 * index}s` }}
          >
            <rect
              x={node.x}
              y={node.y}
              width={node.w}
              height={NODE_H}
              rx="7"
              strokeWidth="1.25"
              className={
                lit
                  ? "pipeline-lit fill-surface stroke-border-strong"
                  : "fill-surface stroke-border-strong"
              }
              style={lit ? { animationDelay: `${litDelay}s` } : undefined}
            />
            <text
              x={node.x + node.w / 2}
              y={node.y + NODE_H / 2}
              textAnchor="middle"
              dominantBaseline="central"
              className={lit ? "pipeline-lit-text fill-fg-muted" : "fill-fg-faint"}
              style={{
                // Nomes longos (em português, "Detecção de anomalias") ganham
                // letra menor para caber na caixa; cada letra ocupa ~0,55 da altura.
                fontSize: Math.min(12.5, (node.w - 14) / (t(node.label).length * 0.55)),
                ...(lit ? { animationDelay: `${litDelay}s` } : {}),
              }}
            >
              {t(node.label)}
            </text>
          </g>
        );
      })}
    </svg>
  );
}
