"use client";

/**
 * Monitoramento dos agentes (ADR-0017, item 8).
 *
 * Todos os números vêm do servidor, calculados das tarefas que rodaram nas
 * análises da pessoa. Um agente que ainda não rodou aparece sem números
 * ("Not run yet") em vez de zeros, que pareceriam medidas.
 */
import {
  Bot,
  BrainCircuit,
  ChartColumn,
  DatabaseZap,
  Radar,
  Sigma,
  type LucideIcon,
} from "lucide-react";
import Link from "next/link";

import { PageHeader } from "@/components/layout/page-header";
import { ErrorState } from "@/components/states/error-state";
import { LoadingState } from "@/components/states/loading-state";
import { Badge } from "@/components/ui/badge";
import { AGENT_DESCRIPTION, AGENT_LABEL } from "@/features/analyses/labels";

import { useAgentStats, type AgentStats } from "./api";
import { useI18n } from "@/i18n";

/** Um ícone por especialista, para reconhecer cada um de relance. */
const AGENT_ICON: Partial<Record<string, LucideIcon>> = {
  data_engineer: DatabaseZap,
  data_analyst: ChartColumn,
  statistician: Sigma,
  anomaly_detector: Radar,
  ml_engineer: BrainCircuit,
};

function Metric({
  label,
  value,
  children,
}: {
  label: string;
  value: string;
  children?: React.ReactNode;
}) {
  return (
    <div className="grid content-start gap-0.5">
      <dt className="text-sm text-fg-muted">{label}</dt>
      <dd className="type-display text-md font-semibold text-fg tabular">{value}</dd>
      {children}
    </div>
  );
}

/**
 * A taxa de sucesso também como barra. É decorativa (o número ao lado já diz
 * tudo), por isso fica escondida dos leitores de tela.
 */
function RateBar({ rate }: { rate: number }) {
  return (
    <div aria-hidden className="mt-1.5 h-1 w-24 overflow-hidden rounded-full bg-border">
      <div
        className={
          rate >= 0.9 ? "h-full bg-success" : rate >= 0.5 ? "h-full bg-warning" : "h-full bg-danger"
        }
        style={{ width: `${Math.round(rate * 100)}%` }}
      />
    </div>
  );
}

function AgentRow({ stats }: { stats: AgentStats }) {
  const { t, tx, fmt } = useI18n();
  const executed = stats.tasks_completed + stats.tasks_failed;
  const name = tx(AGENT_LABEL[stats.agent] ?? stats.agent);
  const Icon = AGENT_ICON[stats.agent] ?? Bot;

  return (
    <li className="group spotlight grid gap-x-10 gap-y-4 border-b border-border px-5 py-5 first:rounded-t-xl last:rounded-b-xl last:border-b-0 lg:grid-cols-[minmax(14rem,18rem)_1fr]">
      <div className="flex content-start items-start gap-4">
        <span className="grid size-10 shrink-0 place-items-center rounded-lg bg-primary-subtle text-primary transition-transform duration-500 ease-[var(--ease-spring)] group-hover:scale-110 group-hover:rotate-6">
          <Icon aria-hidden strokeWidth={1.75} className="size-5" />
        </span>
        <div className="grid gap-1">
          <h2 className="type-display text-md font-semibold text-fg">{name}</h2>
          <p className="text-sm text-fg-muted">{tx(AGENT_DESCRIPTION[stats.agent] ?? "")}</p>
        </div>
      </div>

      <div className="grid gap-4">
        {executed > 0 ? (
          <dl aria-label={t("{name} metrics", { name })} className="flex flex-wrap gap-x-8 gap-y-3">
            <Metric label={t("Steps run")} value={fmt.formatInteger(executed)} />
            <Metric
              label={t("Success rate")}
              value={
                stats.success_rate !== null ? fmt.formatPercent(stats.success_rate * 100) : "—"
              }
            >
              {stats.success_rate !== null ? <RateBar rate={stats.success_rate} /> : null}
            </Metric>
            <Metric
              label={t("Mean duration")}
              value={
                stats.mean_duration_ms !== null ? fmt.formatDuration(stats.mean_duration_ms) : "—"
              }
            />
            <Metric
              label={t("Median duration")}
              value={
                stats.median_duration_ms !== null
                  ? fmt.formatDuration(stats.median_duration_ms)
                  : "—"
              }
            />
            <Metric
              label={t("Last run")}
              value={stats.last_run_at ? fmt.formatRelativeTime(stats.last_run_at) : "—"}
            />
          </dl>
        ) : (
          <p className="text-fg-muted">{t("Not run yet.")}</p>
        )}
        {stats.tasks_failed > 0 || stats.tasks_skipped > 0 ? (
          <p className="text-sm text-fg-muted tabular">
            {fmt.formatInteger(stats.tasks_failed)} {t("failed,")}{" "}
            {fmt.formatInteger(stats.tasks_skipped)}{" "}
            {t("skipped because a step they needed did not finish.")}
          </p>
        ) : null}

        <details className="group">
          <summary className="cursor-pointer link-grow text-sm text-primary">
            {stats.tools.length} {t("tools")}
          </summary>
          <ul className="mt-3 grid gap-2">
            {stats.tools.map((tool) => (
              <li key={tool.name} className="grid gap-0.5">
                <span className="flex flex-wrap items-center gap-2 text-fg">
                  {tool.title}
                  {tool.heavy ? <Badge>{t("Separate process")}</Badge> : null}
                </span>
                <span className="text-sm text-fg-muted">{tool.description}</span>
              </li>
            ))}
          </ul>
        </details>
      </div>
    </li>
  );
}

export function AgentsView() {
  const { t } = useI18n();
  const stats = useAgentStats();

  return (
    <div className="grid gap-8">
      <PageHeader
        title={t("AI agents")}
        description={t(
          "What each specialist has run in your analyses. Durations come from the recorded start and end of every step.",
        )}
      />
      {stats.isPending ? (
        <LoadingState label={t("Loading agents")} rows={5} />
      ) : stats.isError ? (
        <ErrorState
          error={stats.error}
          onRetry={() => stats.refetch()}
          retrying={stats.isFetching}
        />
      ) : (
        <>
          {stats.data.every((item) => item.tasks_completed + item.tasks_failed === 0) ? (
            <p className="rounded-xl border border-border bg-surface-raised px-5 py-4 text-fg">
              {t("No step has run yet. Start an analysis from a")}{" "}
              <Link href="/datasets" className="link-grow text-primary">
                {t("dataset")}
              </Link>{" "}
              {t("and the numbers appear here.")}
            </p>
          ) : null}
          <ul className="rounded-xl border border-border bg-surface">
            {stats.data.map((item) => (
              <AgentRow key={item.agent} stats={item} />
            ))}
          </ul>
        </>
      )}
    </div>
  );
}
