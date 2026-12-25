"use client";

/**
 * O resultado de um treino: o erro de cada modelo, o que mais pesou e, na
 * regressão, cada linha de teste desenhada no valor real e no previsto. As
 * linhas do treino ficam na base, porque não serviram para medir o acerto.
 */
import { useMemo } from "react";

import { scatterShape } from "@/components/field/data-shapes";
import { FieldSlot, useRowsEach } from "@/components/field/field";
import { toCells } from "@/components/field/scale";
import type { ShapeSpace } from "@/components/field/shape";
import { SectionHeading } from "@/components/layout/section-heading";
import { useI18n } from "@/i18n";

import { CellBars } from "./cell-bars";
import type { ModelResult } from "./model-result";
import { plotScale, type PlotScale } from "./plot-scale";
import { RowsField } from "./rows-field";

const TOP_COLUMNS = 5;

/** Eixos, marcas e a diagonal do acerto. O texto embaixo do desenho explica tudo. */
function PlotFrame({ scale }: { scale: PlotScale }) {
  const { fmt } = useI18n();
  return (
    <div aria-hidden className="text-xs text-fg-muted tabular">
      <svg className="absolute inset-0 size-full overflow-visible" preserveAspectRatio="none">
        <line x1="0" y1="100%" x2="100%" y2="0" stroke="var(--text-muted)" />
        <line x1="0" y1="0" x2="0" y2="100%" stroke="var(--border-strong)" />
        <line x1="0" y1="100%" x2="100%" y2="100%" stroke="var(--border-strong)" />
      </svg>
      {scale.ticks.map((tick) => {
        const at = `${scale.position(tick) * 100}%`;
        return (
          <span key={tick}>
            <span className="absolute top-full -translate-x-1/2 pt-1.5" style={{ left: at }}>
              {fmt.formatNumber(tick)}
            </span>
            <span className="absolute right-full translate-y-1/2 pr-2" style={{ bottom: at }}>
              {fmt.formatNumber(tick)}
            </span>
          </span>
        );
      })}
    </div>
  );
}

function PredictionPlot({ result }: { result: ModelResult }) {
  const { t, fmt } = useI18n();
  const { points, target, trainingRows, testRows } = result;
  const rowsEach = useRowsEach(trainingRows + points.length);
  const training = toCells(trainingRows, rowsEach);
  const { scale, shape } = useMemo(() => {
    const scale = plotScale(
      points.map((point) => point.actual),
      points.map((point) => point.predicted),
    );
    const errors = points.map((point) => Math.abs(point.predicted - point.actual));
    const typical = errors.reduce((sum, error) => sum + error, 0) / Math.max(1, errors.length);
    const drawn = points.map(({ actual, predicted }, i) => ({
      x: scale.position(actual),
      y: scale.position(predicted),
      // Quanto maior o erro, mais longe na escala de cores; a distância até a linha diz o mesmo.
      tone: Math.min(1, 0.35 + errors[i]! / (8 * typical || 1)),
    }));
    return { scale, shape: (space: ShapeSpace) => scatterShape(space, drawn, training) };
  }, [points, training]);

  return (
    <figure className="grid content-start gap-3">
      <FieldSlot shape={shape} className="grid gap-10 pl-10">
        <div data-area="plot" className="relative h-[clamp(230px,36vh,420px)]">
          <PlotFrame scale={scale} />
        </div>
        <div data-area="training" className="h-17" />
      </FieldSlot>
      <figcaption className="grid gap-1 pl-10 text-sm text-fg-muted">
        <span>
          {t("Actual {target} across, predicted up. On the line, the model was right.", { target })}
          {scale.root ? ` ${t("Square root scale, to spread out the small values.")}` : null}
        </span>
        <span>
          {points.length < testRows
            ? t("The {n} loose rows are a sample of the {total} test rows.", {
                n: fmt.formatInteger(points.length),
                total: fmt.formatInteger(testRows),
              })
            : t("The {n} loose rows are the test.", { n: fmt.formatInteger(testRows) })}{" "}
          {t("The {n} rows at the bottom trained the model.", {
            n: fmt.formatInteger(trainingRows),
          })}
          {rowsEach > 1
            ? ` ${t("At the bottom, each square is {n} rows.", { n: fmt.formatInteger(rowsEach) })}`
            : null}
        </span>
      </figcaption>
    </figure>
  );
}

export function ModelOutcome({ result }: { result: ModelResult }) {
  const { t, fmt } = useI18n();
  const { models, metric, lowerIsBetter, recommended, importance } = result;
  const score = (value: number) => fmt.formatNumber(value);

  return (
    <div className="grid gap-x-16 gap-y-12 lg:grid-cols-[minmax(0,0.36fr)_minmax(0,0.64fr)]">
      <div className="grid content-start gap-8">
        <section aria-labelledby="models-compared" className="grid gap-4">
          <div className="grid gap-1">
            <SectionHeading id="models-compared">
              {lowerIsBetter ? t("Error of each model") : t("Score of each model")}
            </SectionHeading>
            <p className="text-sm text-fg-muted">
              {metric}. {lowerIsBetter ? t("Lower is better.") : t("Higher is better.")}
            </p>
          </div>
          <CellBars
            label={metric}
            max={lowerIsBetter ? undefined : 1}
            items={models.map(({ name, score: value }) => ({
              label: name === recommended ? t("{model}, recommended", { model: name }) : name,
              value,
              text: score(value),
              highlighted: name === recommended,
            }))}
          />
        </section>
        {importance.length > 0 ? (
          <section aria-labelledby="columns-ranked" className="grid gap-4">
            <div className="grid gap-1">
              <SectionHeading id="columns-ranked">
                {t("What weighs most in the prediction")}
              </SectionHeading>
              <p className="text-sm text-fg-muted">
                {t("How much worse the test gets when the column is shuffled.")}
              </p>
            </div>
            <CellBars
              label={t("Importance of each column")}
              items={importance.slice(0, TOP_COLUMNS).map(({ column, value }, i) => ({
                label: column,
                value,
                text: score(value),
                highlighted: i === 0,
              }))}
            />
          </section>
        ) : null}
      </div>
      {result.points.length > 0 ? (
        <PredictionPlot result={result} />
      ) : (
        <RowsField
          main={{
            rows: result.trainingRows,
            title: t("{n} rows", { n: fmt.formatInteger(result.trainingRows) }),
            caption: t("trained the models"),
          }}
          aside={{
            rows: result.testRows,
            title: fmt.formatInteger(result.testRows),
            caption: t("kept apart for the test"),
          }}
        />
      )}
    </div>
  );
}
