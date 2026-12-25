"use client";

/**
 * Monitoramento dos agentes (ADR-0017, item 8).
 *
 * Todos os números vêm do servidor, calculados das tarefas que rodaram nas
 * análises da pessoa. Um agente que ainda não rodou aparece sem números
 * ("Not run yet") em vez de zeros, que pareceriam medidas.
 *
 * Cada especialista é uma faixa de cor inteira, com a sua figura desenhada
 * pelos quadradinhos do fundo (components/field/glyph-shape.ts).
 */
import Link from "next/link";
import { useMemo } from "react";

import { FieldSlot } from "@/components/field/field";
import { glyphShape } from "@/components/field/glyph-shape";
import type { ShapeSpace } from "@/components/field/shape";
import { PageHeader } from "@/components/layout/page-header";
import { ErrorState } from "@/components/states/error-state";
import { LoadingState } from "@/components/states/loading-state";
import { AGENT_DESCRIPTION, AGENT_LABEL } from "@/features/analyses/labels";
import { useI18n } from "@/i18n";
import { cn } from "@/lib/cn";

import { useAgentStats, type AgentStats } from "./api";

/** As cores de cada faixa (tokens.css) e a tinta que se lê em cima dela. */
const BANDS = [
  { color: "var(--band-1)", ink: "light" },
  { color: "var(--band-2)", ink: "light" },
  { color: "var(--band-3)", ink: "light" },
  { color: "var(--band-4)", ink: "dark" },
  { color: "var(--band-5)", ink: "dark" },
] as const;

const bandOf = (index: number) => BANDS[index % BANDS.length]!;

/** O número em destaque, com o que ele mede logo ao lado. */
function Metric({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex items-baseline gap-2">
      <dt className="order-last text-sm">{label}</dt>
      <dd className="type-display text-md whitespace-nowrap tabular">{value}</dd>
    </div>
  );
}

function AgentNumbers({ stats, name }: { stats: AgentStats; name: string }) {
  const { t, fmt } = useI18n();
  const executed = stats.tasks_completed + stats.tasks_failed;
  if (executed === 0) return <p>{t("Not run yet.")}</p>;
  return (
    <dl
      aria-label={t("{name} metrics", { name })}
      className="flex flex-wrap gap-x-5 gap-y-1 xl:grid"
    >
      <Metric
        label={executed === 1 ? t("step run") : t("steps run")}
        value={fmt.formatInteger(executed)}
      />
      {stats.success_rate !== null ? (
        <Metric
          label={t("finished without error")}
          value={fmt.formatPercent(stats.success_rate * 100)}
        />
      ) : null}
      {stats.median_duration_ms !== null ? (
        <Metric label={t("median per step")} value={fmt.formatDuration(stats.median_duration_ms)} />
      ) : null}
      {stats.mean_duration_ms !== null ? (
        <Metric label={t("mean per step")} value={fmt.formatDuration(stats.mean_duration_ms)} />
      ) : null}
    </dl>
  );
}

function AgentBand({ stats, index, last }: { stats: AgentStats; index: number; last: boolean }) {
  const { t, tx, fmt } = useI18n();
  const name = tx(AGENT_LABEL[stats.agent] ?? stats.agent);
  const { color, ink } = bandOf(index);

  return (
    <li
      className={cn(
        "relative grid grid-cols-[104px_minmax(0,1fr)] content-start gap-x-6 gap-y-3 px-4 pt-10 pb-10 md:px-12",
        "xl:grid-cols-1 xl:grid-rows-[auto_auto_1fr] xl:gap-y-6 xl:pt-30 xl:pr-3 xl:pb-48 xl:pl-9",
        index === 0 && "pt-28 xl:pl-12",
        last && "pb-48",
        ink === "light" ? "text-(--ink-light)" : "text-(--ink-dark)",
      )}
    >
      {/*
       * A cor fica atrás do canvas (-z-10), senão taparia os quadradinhos. Cada
       * faixa começa por baixo da anterior, para o canto redondo dela aparecer.
       */}
      <span
        aria-hidden
        className={cn(
          "absolute inset-x-0 bottom-0",
          index > 0 && "-top-18 xl:top-0 xl:-left-24",
          index === 0 && "top-0",
          !last && "rounded-br-[70px] xl:rounded-r-[90px]",
        )}
        style={{ backgroundColor: color, zIndex: -20 - index }}
      />
      <div
        data-area={stats.agent}
        className="row-span-2 size-[104px] xl:row-span-1 xl:size-[min(182px,13vw)]"
      />
      {/*
       * O texto repete a cor da faixa atrás dele: nenhum quadradinho passa por
       * baixo das letras, e o teste de contraste (axe) consegue medir a cor real.
       */}
      <div className="grid content-start gap-2 xl:gap-4" style={{ backgroundColor: color }}>
        <h2 className="type-display text-lg xl:min-h-[2.4em]">{name}</h2>
        <p>{tx(AGENT_DESCRIPTION[stats.agent] ?? "")}</p>
      </div>
      <div
        className="col-start-2 grid content-start gap-4 xl:col-start-1 xl:content-end"
        style={{ backgroundColor: color }}
      >
        <AgentNumbers stats={stats} name={name} />
        {stats.last_run_at ? (
          <p className="text-sm">
            {t("last run")} {fmt.formatRelativeTime(stats.last_run_at)}
          </p>
        ) : null}
        {stats.tasks_failed > 0 || stats.tasks_skipped > 0 ? (
          <p className="text-sm tabular">
            {fmt.formatInteger(stats.tasks_failed)} {t("failed,")}{" "}
            {fmt.formatInteger(stats.tasks_skipped)}{" "}
            {t("skipped because a step they needed did not finish.")}
          </p>
        ) : null}
        <details>
          <summary className="link-grow cursor-pointer font-medium">
            {stats.tools.length} {t("tools")}
          </summary>
          <ul className="mt-3 grid gap-3">
            {stats.tools.map((tool) => (
              <li key={tool.name} className="grid gap-0.5 text-sm">
                <span className="font-semibold">
                  {tool.title}
                  {tool.heavy ? (
                    <span className="font-normal"> ({t("Separate process")})</span>
                  ) : null}
                </span>
                <span>{tool.description}</span>
              </li>
            ))}
          </ul>
        </details>
      </div>
    </li>
  );
}

function AgentBands({ agents }: { agents: AgentStats[] }) {
  const { t } = useI18n();
  // A forma só muda quando a lista de agentes muda, não a cada número novo.
  const names = agents.map((item) => item.agent).join(",");
  const shape = useMemo(() => {
    const figures = names.split(",").map((name, i) => ({ name, ink: bandOf(i).ink }));
    return (space: ShapeSpace) => glyphShape(space, figures);
  }, [names]);

  return (
    // As faixas vão de ponta a ponta da janela, por cima das margens da página.
    <FieldSlot shape={shape} className="bleed -mt-4 -mb-44 md:-mt-6 md:-mb-48">
      <h1 className="sr-only">{t("AI agents")}</h1>
      <ul className="grid xl:min-h-dvh xl:grid-cols-5">
        {agents.map((item, index) => (
          <AgentBand
            key={item.agent}
            stats={item}
            index={index}
            last={index === agents.length - 1}
          />
        ))}
      </ul>
    </FieldSlot>
  );
}

export function AgentsView() {
  const { t } = useI18n();
  const stats = useAgentStats();

  if (stats.isPending || stats.isError) {
    return (
      <div className="grid gap-8 pt-20">
        <PageHeader title={t("AI agents")} />
        {stats.isPending ? (
          <LoadingState label={t("Loading agents")} rows={5} />
        ) : (
          <ErrorState
            error={stats.error}
            onRetry={() => stats.refetch()}
            retrying={stats.isFetching}
          />
        )}
      </div>
    );
  }

  const nothingRan = stats.data.every((item) => item.tasks_completed + item.tasks_failed === 0);
  return (
    <>
      <AgentBands agents={stats.data} />
      {nothingRan ? (
        <p className="fixed inset-x-4 bottom-32 z-30 mx-auto max-w-xl rounded-d bg-surface py-3 pr-7 pl-5 text-fg [--d:26px]">
          {t("No step has run yet. Start an analysis from a")}{" "}
          <Link href="/datasets" className="link-grow text-primary">
            {t("dataset")}
          </Link>{" "}
          {t("and the numbers appear here.")}
        </p>
      ) : null}
    </>
  );
}
