/**
 * Nomes e selos exibidos para tipos, status e agentes.
 * O backend usa códigos estáveis (ex.: "data_quality"); aqui viram texto legível.
 */
import { Badge } from "@/components/ui/badge";
import { Spinner } from "@/components/ui/spinner";

import type { AnalysisStatus, AnalysisType, TaskStatus } from "./api";

export const TYPE_LABEL: Record<AnalysisType, string> = {
  exploratory: "Exploratory analysis",
  data_quality: "Data quality check",
  statistical: "Statistical tests",
  anomaly_detection: "Anomaly detection",
  machine_learning: "Machine learning",
};

export const TYPE_DESCRIPTION: Record<AnalysisType, string> = {
  exploratory: "Statistics, correlations, frequent categories and trends over time.",
  data_quality: "Column types, empty cells, repeated rows and mixed value types.",
  statistical: "Whether groups differ and columns are related, with p-values and effect sizes.",
  anomaly_detection:
    "Rows with unusual values, how severe they are and which columns explain them.",
  machine_learning:
    "Models that predict a column you choose, or groups of similar rows when you choose none.",
};

export const AGENT_DESCRIPTION: Record<string, string> = {
  data_engineer: "Checks the structure and quality of the data before anything else runs.",
  data_analyst: "Describes the data: statistics, frequent values, relationships and trends.",
  statistician: "Tests whether differences and relationships are real, with effect sizes.",
  anomaly_detector: "Finds rows that look unlike the rest and explains which columns stand out.",
  ml_engineer: "Trains and compares predictive models, or groups similar rows.",
};

export const AGENT_LABEL: Record<string, string> = {
  data_engineer: "Data engineer",
  data_analyst: "Data analyst",
  statistician: "Statistician",
  anomaly_detector: "Anomaly detector",
  ml_engineer: "ML engineer",
};

const STATUS_LABEL: Record<AnalysisStatus, string> = {
  queued: "Queued",
  planning: "Planning",
  running: "Running",
  completed: "Completed",
  failed: "Failed",
  cancelled: "Cancelled",
};

export function AnalysisStatusBadge({ status }: { status: AnalysisStatus }) {
  if (status === "completed") return <Badge tone="success">{STATUS_LABEL.completed}</Badge>;
  if (status === "failed") return <Badge tone="danger">{STATUS_LABEL.failed}</Badge>;
  if (status === "cancelled") return <Badge>{STATUS_LABEL.cancelled}</Badge>;
  return (
    <Badge tone="info">
      <Spinner className="size-3" />
      {STATUS_LABEL[status]}
    </Badge>
  );
}

const TASK_LABEL: Record<TaskStatus, string> = {
  pending: "Waiting",
  running: "Running",
  completed: "Done",
  failed: "Failed",
  skipped: "Skipped",
  cancelled: "Cancelled",
};

export function TaskStatusBadge({ status }: { status: TaskStatus }) {
  if (status === "completed") return <Badge tone="success">{TASK_LABEL.completed}</Badge>;
  if (status === "failed") return <Badge tone="danger">{TASK_LABEL.failed}</Badge>;
  if (status === "skipped") return <Badge tone="warning">{TASK_LABEL.skipped}</Badge>;
  if (status === "running") {
    return (
      <Badge tone="info">
        <Spinner className="size-3" />
        {TASK_LABEL.running}
      </Badge>
    );
  }
  return <Badge>{TASK_LABEL[status]}</Badge>;
}
