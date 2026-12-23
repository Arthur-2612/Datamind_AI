"use client";

/**
 * Nomes e selos exibidos para tipos, status e agentes.
 * O backend usa códigos estáveis (ex.: "data_quality"); aqui viram texto legível.
 */
import { Badge } from "@/components/ui/badge";
import { Spinner } from "@/components/ui/spinner";

import type { AnalysisStatus, AnalysisType, TaskStatus } from "./api";
import type { MessageKey } from "@/i18n";
import { useI18n } from "@/i18n";

export const TYPE_LABEL = {
  exploratory: "Exploratory analysis",
  data_quality: "Data quality check",
  statistical: "Statistical tests",
  anomaly_detection: "Anomaly detection",
  machine_learning: "Machine learning",
} satisfies Record<AnalysisType, MessageKey>;

/** O título do relatório de cada tipo, o mesmo que o PDF usa. */
export const REPORT_TITLE = {
  exploratory: "Exploratory analysis report",
  data_quality: "Data quality report",
  statistical: "Statistical analysis report",
  anomaly_detection: "Anomaly detection report",
  machine_learning: "Machine learning report",
} satisfies Record<AnalysisType, MessageKey>;

export const TYPE_DESCRIPTION = {
  exploratory: "Statistics, correlations, frequent categories and trends over time.",
  data_quality: "Column types, empty cells, repeated rows and mixed value types.",
  statistical: "Whether groups differ and columns are related, with p-values and effect sizes.",
  anomaly_detection:
    "Rows with unusual values, how severe they are and which columns explain them.",
  machine_learning:
    "Models that predict a column you choose, or groups of similar rows when you choose none.",
} satisfies Record<AnalysisType, MessageKey>;

export const AGENT_DESCRIPTION: Partial<Record<string, MessageKey>> = {
  data_engineer: "Checks the structure and quality of the data before anything else runs.",
  data_analyst: "Describes the data: statistics, frequent values, relationships and trends.",
  statistician: "Tests whether differences and relationships are real, with effect sizes.",
  anomaly_detector: "Finds rows that look unlike the rest and explains which columns stand out.",
  ml_engineer: "Trains and compares predictive models, or groups similar rows.",
};

export const AGENT_LABEL: Partial<Record<string, MessageKey>> = {
  data_engineer: "Data engineer",
  data_analyst: "Data analyst",
  statistician: "Statistician",
  anomaly_detector: "Anomaly detector",
  ml_engineer: "ML engineer",
};

const STATUS_LABEL = {
  queued: "Queued",
  planning: "Planning",
  running: "Running",
  completed: "Completed",
  failed: "Failed",
  cancelled: "Cancelled",
} satisfies Record<AnalysisStatus, MessageKey>;

export function AnalysisStatusBadge({ status }: { status: AnalysisStatus }) {
  const { t } = useI18n();
  if (status === "completed") return <Badge tone="success">{t(STATUS_LABEL.completed)}</Badge>;
  if (status === "failed") return <Badge tone="danger">{t(STATUS_LABEL.failed)}</Badge>;
  if (status === "cancelled") return <Badge>{t(STATUS_LABEL.cancelled)}</Badge>;
  return (
    <Badge tone="info">
      <Spinner className="size-3" />
      {t(STATUS_LABEL[status])}
    </Badge>
  );
}

const TASK_LABEL = {
  pending: "Waiting",
  running: "Running",
  completed: "Done",
  failed: "Failed",
  skipped: "Skipped",
  cancelled: "Cancelled",
} satisfies Record<TaskStatus, MessageKey>;

export function TaskStatusBadge({ status }: { status: TaskStatus }) {
  const { t } = useI18n();
  if (status === "completed") return <Badge tone="success">{t(TASK_LABEL.completed)}</Badge>;
  if (status === "failed") return <Badge tone="danger">{t(TASK_LABEL.failed)}</Badge>;
  if (status === "skipped") return <Badge tone="warning">{t(TASK_LABEL.skipped)}</Badge>;
  if (status === "running") {
    return (
      <Badge tone="info">
        <Spinner className="size-3" />
        {t(TASK_LABEL.running)}
      </Badge>
    );
  }
  return <Badge>{t(TASK_LABEL[status])}</Badge>;
}
