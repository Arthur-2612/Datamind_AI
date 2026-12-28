"use client";

/**
 * Desenha um gráfico do resultado com Plotly.
 *
 * O Plotly é grande (cerca de 1 MB), então só é baixado quando a tela tem um
 * gráfico (import dinâmico). Embaixo de cada gráfico há a tabela com os
 * mesmos números, para quem usa leitor de tela ou quer conferir valores.
 */
import { useEffect, useRef, useState } from "react";

import { Skeleton } from "@/components/ui/skeleton";
import { useTheme } from "@/hooks/use-theme";

import type { Chart } from "./api";
import { plotlyLocale } from "./chart-locale";
import { chartTable, toLayout, toTraces, type ChartTheme } from "./chart-spec";
import { ResultTable } from "./result-table";
import { useI18n } from "@/i18n";

type DrawState = "loading" | "drawn" | "failed";

/** Lê as cores do tema atual direto das variáveis CSS (tokens.css). */
function readChartTheme(): ChartTheme {
  const style = getComputedStyle(document.documentElement);
  const token = (name: string) => style.getPropertyValue(`--${name}`).trim();
  return {
    series: [1, 2, 3, 4, 5].map((n) => token(`chart-${n}`)),
    text: token("text"),
    muted: token("text-muted"),
    grid: token("border"),
    surface: token("surface"),
    negative: token("chart-5"),
  };
}

export function ChartView({ chart }: { chart: Chart }) {
  const { t, fmt, locale } = useI18n();
  const plot = useRef<HTMLDivElement>(null);
  const [state, setState] = useState<DrawState>("loading");
  const { theme } = useTheme();
  const data = chartTable(chart, t);

  useEffect(() => {
    const element = plot.current;
    if (!element) return;
    let cancelled = false;
    let drawn = false;

    import("plotly.js-cartesian-dist-min")
      .then(async ({ default: Plotly }) => {
        if (cancelled) return;
        const colors = readChartTheme();
        await Plotly.react(
          element,
          toTraces(chart, colors, t),
          toLayout(chart, colors, locale === "pt" ? ",." : ".,"),
          {
            // Sem barra de botões: ela teria botões focáveis dentro de uma área
            // aria-hidden e um botão que envia o gráfico para fora (Chart Studio).
            displayModeBar: false,
            responsive: true,
            ...plotlyLocale(locale),
          },
        );
        drawn = true;
        if (!cancelled) setState("drawn");
      })
      .catch(() => {
        if (!cancelled) setState("failed");
      });

    return () => {
      cancelled = true;
      if (drawn) {
        // Libera a memória do gráfico quando ele sai da tela ou muda de tema.
        void import("plotly.js-cartesian-dist-min").then(({ default: Plotly }) =>
          Plotly.purge(element),
        );
      }
    };
  }, [chart, theme, t, locale]);

  return (
    <figure className="grid gap-2">
      <figcaption className="text-sm font-medium text-fg">{chart.title}</figcaption>
      <div className="relative min-h-[300px] rounded-xl bg-surface p-2">
        {state === "loading" ? (
          <Skeleton className="absolute inset-2" aria-label={t("Loading chart")} />
        ) : null}
        {state === "failed" ? (
          <p role="alert" className="p-4 text-sm text-fg-muted">
            {t("The chart could not be drawn. Its numbers are in the table below.")}
          </p>
        ) : null}
        {/* O Plotly desenha aqui. aria-hidden: a tabela abaixo tem os mesmos dados. */}
        <div ref={plot} aria-hidden className={state === "failed" ? "hidden" : undefined} />
      </div>
      <details open={state === "failed"} className="group text-sm">
        <summary className="cursor-pointer text-fg-muted hover:text-fg">
          {t("Chart data as a table")}
        </summary>
        <div className="mt-2 grid gap-2">
          <ResultTable columns={data.columns} rows={data.rows} />
          {data.total > data.rows.length ? (
            <p className="text-fg-muted">
              {t("Showing the first")} {fmt.formatInteger(data.rows.length)} {t("of")}{" "}
              {fmt.formatInteger(data.total)} {t("points.")}
            </p>
          ) : null}
        </div>
      </details>
    </figure>
  );
}
