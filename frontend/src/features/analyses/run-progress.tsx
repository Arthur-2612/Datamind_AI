"use client";

/**
 * A análise acontecendo: os passos do plano à esquerda e as linhas do dataset
 * à direita. Só mostra o que o servidor já informou: a varredura anda enquanto
 * há um passo rodando, e as linhas marcadas aparecem quando um detector termina.
 */
import { useI18n, type I18n } from "@/i18n";
import { cn } from "@/lib/cn";

import type { AnalysisDetail, AnalysisTask } from "./api";
import { CellBars } from "./cell-bars";
import { FACT, factNumber, factValue, mainDetection } from "./finding";
import { AGENT_LABEL } from "./labels";
import { valueText } from "./result-table";
import { RowsField } from "./rows-field";
import { SectionHeading } from "@/components/layout/section-heading";

/** Os dois primeiros fatos do passo, sem repetir o total de linhas em todos. */
function stepSummary(task: AnalysisTask, i18n: I18n): string | null {
  const anomalies = factNumber(task, "anomalies");
  if (anomalies !== undefined) {
    return i18n.t("{n} unusual rows", { n: i18n.fmt.formatInteger(anomalies) });
  }
  const facts = (task.result?.facts ?? []).filter(
    ({ label }) => !(FACT.rows as readonly string[]).includes(label),
  );
  if (facts.length === 0) return null;
  return facts
    .slice(0, 2)
    .map(({ label, value }) => `${label}: ${valueText(value, i18n)}`)
    .join(", ");
}

function stepDuration({ started_at, finished_at }: AnalysisTask): number | null {
  if (!started_at || !finished_at) return null;
  return new Date(finished_at).getTime() - new Date(started_at).getTime();
}

function Step({ task }: { task: AnalysisTask }) {
  const i18n = useI18n();
  const { t, tx, fmt } = i18n;
  const running = task.status === "running";
  const duration = stepDuration(task);
  const agent = tx(AGENT_LABEL[task.agent] ?? task.agent);

  const right = {
    pending: t("waiting"),
    running: t("now"),
    completed: duration === null ? t("done") : fmt.formatDuration(duration),
    failed: t("failed"),
    skipped: t("skipped"),
    cancelled: t("cancelled"),
  }[task.status];

  return (
    <li
      aria-current={running ? "step" : undefined}
      className={cn(
        "grid grid-cols-[auto_minmax(0,1fr)_auto] items-baseline gap-x-4 rounded-d py-2.5 pr-6 pl-4 [--d:30px]",
        running ? "bg-primary text-primary-fg" : "text-fg",
      )}
    >
      <span
        aria-hidden
        className={cn(
          "size-2.5 translate-y-px rounded-[1px] border-2 border-current",
          task.status === "completed" && "border-success bg-success",
          task.status === "failed" && "border-danger bg-danger",
          running && "bg-current",
        )}
      />
      <span className="grid gap-0.5">
        <span className={cn("font-semibold", running && "type-display text-md")}>{task.title}</span>
        <span className={cn("text-sm", !running && "text-fg-muted")}>
          {running
            ? t("{agent} working", { agent })
            : (task.error_message ?? stepSummary(task, i18n) ?? agent)}
        </span>
      </span>
      <span className={cn("text-sm tabular", !running && "text-fg-muted")}>{right}</span>
    </li>
  );
}

/** O bloco de linhas, com as que um detector marcou separadas. */
function DetectedRows({
  tasks,
  detection,
  working,
}: {
  tasks: readonly AnalysisTask[];
  detection: AnalysisTask | undefined;
  working: boolean;
}) {
  const { t, fmt } = useI18n();
  // Quantas linhas há só se sabe quando o primeiro passo termina de lê-las.
  const total =
    factNumber(detection, "rowsChecked") ??
    tasks.map((task) => factNumber(task, "rows")).find((rows) => rows !== undefined);
  if (total === undefined) {
    return <p className="self-center text-fg-muted">{t("Reading the rows of the dataset.")}</p>;
  }
  const found = factNumber(detection, "anomalies");
  const method = String(factValue(detection, "method") ?? "");
  return (
    <RowsField
      working={working}
      main={{
        rows: total - (found ?? 0),
        title: t("{n} rows", { n: fmt.formatInteger(total - (found ?? 0)) }),
        caption: found === undefined ? t("in this version of the data") : t("within the usual"),
      }}
      aside={
        found === undefined
          ? undefined
          : {
              rows: found,
              title: fmt.formatInteger(found),
              caption: t("unusual rows by {method}", { method }),
            }
      }
    />
  );
}

const TWO_COLUMNS = "grid gap-x-16 gap-y-10 lg:grid-cols-[minmax(0,0.42fr)_minmax(0,0.58fr)]";

export function RunProgress({ tasks }: { tasks: readonly AnalysisTask[] }) {
  const { t } = useI18n();
  const detection = tasks.findLast((task) => factNumber(task, "anomalies") !== undefined);
  return (
    <div className={TWO_COLUMNS}>
      <ol aria-label={t("Steps of the analysis")} className="-ml-4 grid content-start gap-1">
        {tasks.map((task) => (
          <Step key={task.id} task={task} />
        ))}
      </ol>
      <DetectedRows
        tasks={tasks}
        detection={detection}
        working={tasks.some((task) => task.status === "running")}
      />
    </div>
  );
}

/** O fim de uma detecção de anomalias: quanto cada método achou e as linhas separadas. */
export function AnomalyOutcome({ analysis }: { analysis: AnalysisDetail }) {
  const { t, fmt } = useI18n();
  const detection = mainDetection(analysis);
  if (!detection) return null;
  const methods = analysis.tasks.flatMap((task) => {
    const value = factNumber(task, "anomalies");
    const method = factValue(task, "method");
    if (value === undefined || typeof method !== "string") return [];
    return [
      {
        label: method,
        value,
        text: fmt.formatInteger(value),
        highlighted: task === detection,
      },
    ];
  });
  return (
    <div className={TWO_COLUMNS}>
      <section aria-labelledby="methods-compared" className="grid content-start gap-4">
        <div className="grid gap-1">
          <SectionHeading id="methods-compared">{t("Unusual rows by method")}</SectionHeading>
          <p className="text-sm text-fg-muted">
            {t("Each method has its own idea of unusual, so the counts differ.")}
          </p>
        </div>
        <CellBars label={t("Unusual rows by method")} items={methods} />
      </section>
      <DetectedRows tasks={analysis.tasks} detection={detection} working={false} />
    </div>
  );
}
