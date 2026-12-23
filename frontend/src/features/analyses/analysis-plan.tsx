"use client";

/**
 * O plano como grafo: colunas por profundidade de dependência e linhas
 * ligando cada passo aos passos de que ele depende.
 *
 * As linhas são só desenho (aria-hidden). Para leitores de tela, cada cartão
 * diz em texto de quais passos depende, na ordem do plano.
 */
import { cn } from "@/lib/cn";

import type { AnalysisTask } from "./api";
import { AGENT_LABEL, TaskStatusBadge } from "./labels";
import { layoutPlan, NODE_HEIGHT, NODE_WIDTH } from "./plan-layout";
import { useI18n } from "@/i18n";

const EDGE_CLASS: Partial<Record<AnalysisTask["status"], string>> = {
  completed: "stroke-success",
  running: "stroke-primary",
  failed: "stroke-danger",
};

export function AnalysisPlan({ tasks }: { tasks: AnalysisTask[] }) {
  const { t, tx } = useI18n();
  const layout = layoutPlan(tasks);
  // Número de cada passo (1, 2, 3...) na ordem do plano, como na lista de etapas.
  const number = new Map(
    [...tasks].sort((a, b) => a.position - b.position).map((task, index) => [task.key, index + 1]),
  );
  const status = new Map(tasks.map((task) => [task.key, task.status]));

  return (
    <div
      role="region"
      aria-label={t("Plan diagram")}
      // tabIndex: quem usa teclado consegue rolar o grafo para os lados.
      tabIndex={0}
      className="overflow-x-auto rounded-xl border border-border bg-bg-subtle p-4"
    >
      <div className="relative" style={{ width: layout.width, height: layout.height }}>
        <svg
          aria-hidden
          width={layout.width}
          height={layout.height}
          className="absolute inset-0 overflow-visible"
        >
          {layout.edges.map((edge) => (
            <path
              key={`${edge.from}-${edge.to}`}
              d={edge.path}
              fill="none"
              strokeWidth={1.5}
              className={cn(
                "stroke-border-strong",
                // A linha ganha a cor do passo de origem quando ele já terminou.
                EDGE_CLASS[status.get(edge.from) ?? "pending"],
              )}
            />
          ))}
        </svg>
        <ol>
          {layout.nodes.map(({ step, x, y }) => (
            <li
              key={step.key}
              className={cn(
                "absolute grid content-between rounded-md border bg-surface px-3 py-2",
                step.status === "running" ? "border-primary" : "border-border-strong",
              )}
              style={{ left: x, top: y, width: NODE_WIDTH, height: NODE_HEIGHT }}
            >
              <span className="flex items-start gap-2">
                <span className="text-sm text-fg-muted tabular">{number.get(step.key)}.</span>
                <span className="line-clamp-2 text-sm leading-snug text-fg" title={step.title}>
                  {step.title}
                </span>
              </span>
              <span className="flex items-center justify-between gap-2 text-sm text-fg-muted">
                <span className="truncate">
                  {tx(AGENT_LABEL[step.agent] ?? step.agent)}
                  {step.depends_on.length > 0 ? (
                    <span className="sr-only">
                      {t(", after step")}
                      {step.depends_on.length > 1 ? "s" : ""}{" "}
                      {step.depends_on.map((key) => number.get(key) ?? key).join(", ")}
                    </span>
                  ) : null}
                </span>
                <TaskStatusBadge status={step.status} />
              </span>
            </li>
          ))}
        </ol>
      </div>
    </div>
  );
}
