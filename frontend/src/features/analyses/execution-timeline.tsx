"use client";

/**
 * Linha do tempo dos agentes: quando cada passo rodou, quem rodou, quanto
 * durou e como terminou. As barras mostram os passos no mesmo eixo de tempo,
 * do primeiro ao último instante conhecido da análise.
 */
import { cn } from "@/lib/cn";

import type { AnalysisTask } from "./api";
import type { AnalysisEvent } from "./events";
import { AGENT_LABEL, TaskStatusBadge } from "./labels";
import { barGeometry, buildTimeline } from "./timeline";
import { useI18n } from "@/i18n";

const BAR_CLASS: Partial<Record<AnalysisTask["status"], string>> = {
  completed: "bg-success",
  failed: "bg-danger",
  running: "bg-primary animate-pulse motion-reduce:animate-none",
  cancelled: "bg-fg-faint",
};

export function ExecutionTimeline({
  tasks,
  events,
}: {
  tasks: AnalysisTask[];
  events: AnalysisEvent[];
}) {
  const { t, tx, fmt } = useI18n();
  const clock = (ms: number) => fmt.formatClockTime(new Date(ms).toISOString());
  const timeline = buildTimeline(tasks, events);
  const { origin, finish } = timeline;

  return (
    <div className="grid gap-3">
      {origin !== null && finish !== null ? (
        <p className="text-sm text-fg-muted tabular">
          {t("Started at")} {clock(origin)}
          {timeline.plannedAt !== null
            ? t(", plan ready at {time}", { time: clock(timeline.plannedAt) })
            : null}
          {timeline.endedAt !== null
            ? t(", ended at {time} after {duration}", {
                time: clock(timeline.endedAt),
                duration: fmt.formatDuration(timeline.endedAt - origin),
              })
            : null}
          .
        </p>
      ) : (
        <p className="text-sm text-fg-muted">{t("No step has started yet.")}</p>
      )}

      <ol
        aria-label={t("Timeline")}
        className="grid gap-px overflow-hidden rounded-xl border border-border bg-border"
      >
        {timeline.rows.map((row, index) => {
          const bar = origin !== null && finish !== null ? barGeometry(row, origin, finish) : null;
          return (
            <li key={row.task.id} className="grid gap-2 bg-surface px-3 py-2.5">
              <div className="flex items-start justify-between gap-3">
                <span className="grid gap-0.5">
                  <span className="text-fg">
                    <span className="text-fg-muted tabular">{index + 1}. </span>
                    {row.task.title}
                  </span>
                  <span className="text-sm text-fg-muted tabular">
                    {tx(AGENT_LABEL[row.task.agent] ?? row.task.agent)}
                    {row.start !== null ? `, ${clock(row.start)}` : null}
                    {row.durationMs !== null ? `, ${fmt.formatDuration(row.durationMs)}` : null}
                  </span>
                </span>
                <TaskStatusBadge status={row.task.status} />
              </div>
              {/* A barra é só desenho; o texto acima já diz horário e duração. */}
              <div aria-hidden className="relative h-1.5 rounded-full bg-bg-subtle">
                {bar ? (
                  <span
                    className={cn(
                      "absolute inset-y-0 rounded-full",
                      BAR_CLASS[row.task.status] ?? "bg-fg-faint",
                    )}
                    style={{ left: `${bar.left}%`, width: `${bar.width}%` }}
                  />
                ) : null}
              </div>
              {row.message && row.task.status !== "completed" ? (
                <span
                  className={cn(
                    "text-sm",
                    row.task.status === "failed" ? "text-danger" : "text-fg-muted",
                  )}
                >
                  {row.message}
                </span>
              ) : null}
            </li>
          );
        })}
      </ol>
    </div>
  );
}
