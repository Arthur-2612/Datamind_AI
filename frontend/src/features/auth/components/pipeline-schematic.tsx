/**
 * The agent pipeline a full analysis runs through, drawn from
 * docs/agents/agent-architecture.md. Product information, not decoration:
 * specialists call Python tools, so every number in a result is computed.
 */
const NODE_H = 32;

interface Node {
  label: string;
  x: number;
  y: number;
  w: number;
  emphasis?: boolean;
}

const SPECIALISTS: Node[] = [
  { label: "Data analyst", x: 2, y: 216, w: 118 },
  { label: "Statistician", x: 130, y: 216, w: 118 },
  { label: "Anomaly detection", x: 258, y: 216, w: 118 },
  { label: "ML engineer", x: 386, y: 216, w: 118 },
];

const NODES: Node[] = [
  { label: "Your question", x: 193, y: 8, w: 130 },
  { label: "Orchestrator", x: 193, y: 72, w: 130, emphasis: true },
  { label: "Data engineer", x: 193, y: 136, w: 130 },
  ...SPECIALISTS,
  { label: "Visualization", x: 193, y: 296, w: 130 },
  { label: "Report", x: 193, y: 360, w: 130 },
];

const CX = 258;
const centerOf = (n: Node) => n.x + n.w / 2;

const EDGES = [
  `M${CX} 40V72`,
  `M${CX} 104V136`,
  ...SPECIALISTS.map((s) => `M${CX} 168C${CX} 192 ${centerOf(s)} 192 ${centerOf(s)} 216`),
  ...SPECIALISTS.map((s) => `M${centerOf(s)} 248C${centerOf(s)} 272 ${CX} 272 ${CX} 296`),
  `M${CX} 328V360`,
];

// One traversal from the question to the report, through one specialist; it rests on the report.
const TRACE = `M${CX} 24V216C${CX} 192 ${centerOf(SPECIALISTS[2]!)} 192 ${centerOf(SPECIALISTS[2]!)} 232C${centerOf(SPECIALISTS[2]!)} 272 ${CX} 272 ${CX} 360`;

export function PipelineSchematic() {
  return (
    <figure className="grid w-full max-w-[30rem] gap-6">
      <svg
        viewBox="0 0 506 400"
        role="img"
        aria-labelledby="pipeline-title"
        className="w-full overflow-visible"
      >
        <title id="pipeline-title">
          Your question goes to the orchestrator, which plans the work. A data engineer prepares the
          dataset; a data analyst, statistician, anomaly detection and ML engineer agents run Python
          tools on it; results become visualizations and a report.
        </title>
        <g fill="none" className="stroke-border-strong" strokeWidth="1.25">
          {EDGES.map((d) => (
            <path key={d} d={d} />
          ))}
        </g>
        {NODES.map((node) => (
          <g key={node.label}>
            <rect
              x={node.x}
              y={node.y}
              width={node.w}
              height={NODE_H}
              rx="6"
              className={
                node.emphasis ? "fill-surface stroke-primary" : "fill-surface stroke-border-strong"
              }
              strokeWidth="1.25"
            />
            <text
              x={node.x + node.w / 2}
              y={node.y + NODE_H / 2}
              textAnchor="middle"
              dominantBaseline="central"
              className={node.emphasis ? "fill-fg" : "fill-fg-muted"}
              style={{ fontSize: 12.5 }}
            >
              {node.label}
            </text>
          </g>
        ))}
        <circle r="3.5" className="fill-primary motion-reduce:hidden">
          <animateMotion
            dur="2.8s"
            begin="0.4s"
            fill="freeze"
            path={TRACE}
            keyPoints="0;1"
            keyTimes="0;1"
            calcMode="spline"
            keySplines="0.4 0 0.2 1"
          />
        </circle>
      </svg>
      <figcaption className="grid max-w-md gap-1.5 text-base">
        <span className="font-medium text-fg">
          Agents plan the work. Python computes the numbers.
        </span>
        <span className="text-fg-muted">
          Every statistic, model metric and chart in DataMind comes from code that ran on your data,
          and each result shows which tool produced it.
        </span>
      </figcaption>
    </figure>
  );
}
