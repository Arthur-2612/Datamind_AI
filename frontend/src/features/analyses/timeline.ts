/**
 * Linha do tempo da execução (ADR-0017, item 6), montada a partir dos eventos.
 *
 * Cada passo vira uma linha com início, fim, duração e resultado. Os horários
 * vêm dos eventos (task.started, task.completed...); se eles ainda não
 * chegaram (ou o stream não funcionou), usamos as datas gravadas no próprio
 * passo. A duração é a medida pelo servidor (duration_ms), não estimada aqui.
 */
import type { AnalysisTask } from "./api";
import type { AnalysisEvent } from "./events";

export interface TimelineRow {
  task: AnalysisTask;
  start: number | null;
  end: number | null;
  durationMs: number | null;
  message: string | null;
}

export interface Timeline {
  rows: TimelineRow[];
  /** Primeiro e último instantes conhecidos (ms desde 1970). */
  origin: number | null;
  finish: number | null;
  plannedAt: number | null;
  endedAt: number | null;
}

const TASK_END_EVENTS = new Set(["task.completed", "task.failed", "task.skipped"]);
const ANALYSIS_END_EVENTS = new Set([
  "analysis.completed",
  "analysis.failed",
  "analysis.cancelled",
]);

function time(iso: string | null | undefined): number | null {
  if (!iso) return null;
  const value = new Date(iso).getTime();
  return Number.isNaN(value) ? null : value;
}

function numberField(payload: Record<string, unknown>, name: string): number | null {
  const value = payload[name];
  return typeof value === "number" && Number.isFinite(value) ? value : null;
}

function textField(payload: Record<string, unknown>, name: string): string | null {
  const value = payload[name];
  return typeof value === "string" && value ? value : null;
}

export function buildTimeline(
  tasks: readonly AnalysisTask[],
  events: readonly AnalysisEvent[],
): Timeline {
  const started = new Map<string, AnalysisEvent>();
  const ended = new Map<string, AnalysisEvent>();
  let plannedAt: number | null = null;
  let endedAt: number | null = null;

  for (const event of events) {
    if (event.event_type === "analysis.planned") plannedAt = time(event.created_at);
    if (ANALYSIS_END_EVENTS.has(event.event_type)) endedAt = time(event.created_at);
    if (!event.task_key) continue;
    if (event.event_type === "task.started") started.set(event.task_key, event);
    if (TASK_END_EVENTS.has(event.event_type)) ended.set(event.task_key, event);
  }

  const rows = [...tasks]
    .sort((a, b) => a.position - b.position)
    .map((task) => {
      const startEvent = started.get(task.key);
      const endEvent = ended.get(task.key);
      const start = time(startEvent?.created_at) ?? time(task.started_at);
      const end = time(endEvent?.created_at) ?? time(task.finished_at);
      const measured = endEvent ? numberField(endEvent.payload, "duration_ms") : null;
      return {
        task,
        start,
        end,
        durationMs: measured ?? (start !== null && end !== null ? end - start : null),
        message: (endEvent && textField(endEvent.payload, "message")) ?? task.error_message,
      };
    });

  const instants = [
    ...events.map((event) => time(event.created_at)),
    ...rows.flatMap((row) => [row.start, row.end]),
  ].filter((value): value is number => value !== null);

  return {
    rows,
    origin: instants.length > 0 ? Math.min(...instants) : null,
    finish: instants.length > 0 ? Math.max(...instants) : null,
    plannedAt,
    endedAt,
  };
}

/** Posição e largura da barra de um passo, em % da linha do tempo inteira. */
export function barGeometry(
  row: Pick<TimelineRow, "start" | "end">,
  origin: number,
  finish: number,
): { left: number; width: number } | null {
  if (row.start === null) return null;
  const span = Math.max(finish - origin, 1);
  const end = row.end ?? finish; // ainda rodando: vai até o último instante conhecido
  const left = ((row.start - origin) / span) * 100;
  // Largura mínima para um passo muito rápido continuar visível.
  const width = Math.max(((end - row.start) / span) * 100, 1);
  return { left: Math.min(left, 99), width: Math.min(width, 100 - Math.min(left, 99)) };
}
