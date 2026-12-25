"use client";

/**
 * Uma coluna desenhada com as próprias linhas do dataset: o histograma da visão
 * geral e o violino da página do dataset. Os quadradinhos ficam no canvas do
 * fundo (components/field); aqui estão o lugar deles e os números em texto.
 */
import { useMemo } from "react";

import { histogramShape, violinShape } from "@/components/field/data-shapes";
import { FieldSlot, useSmallScreen } from "@/components/field/field";
import { MAX_CELLS, MAX_CELLS_SMALL_SCREEN, rowsPerCell } from "@/components/field/scale";
import type { ShapeSpace } from "@/components/field/shape";
import { cn } from "@/lib/cn";
import { useI18n } from "@/i18n";

import type { ColumnProfile } from "./api";
import { bandLabel, bandStacks, columnBands, type Band } from "./bands";

/** Quantas linhas cada quadradinho representa nesta tela. */
export function useRowsEach(rowCount: number): number {
  return rowsPerCell(rowCount, useSmallScreen() ? MAX_CELLS_SMALL_SCREEN : MAX_CELLS);
}

/** Os nomes das faixas e as contagens. No celular, só parte cabe; o leitor de tela ouve tudo. */
function BandAxis({ column, bands }: { column: string; bands: readonly Band[] }) {
  const i18n = useI18n();
  const { t, fmt } = i18n;
  // Dez faixas não cabem escritas na largura de um celular: mostramos uma sim, uma não.
  const crowded = bands.length > 6;
  return (
    <ol aria-label={t("Rows in each range of {column}", { column })} className="flex pt-2">
      {bands.map((band, i) => (
        <li key={i} className="min-w-0 flex-1 px-0.5 text-center">
          <span className={cn("block", crowded && i % 2 === 1 && "max-lg:sr-only")}>
            <span
              className={cn(
                "block truncate text-sm text-fg-muted",
                crowded &&
                  (band.kind === "range"
                    ? "max-lg:sr-only"
                    : "max-md:overflow-visible max-md:text-xs"),
              )}
            >
              {bandLabel(band, i18n)}
            </span>
            {crowded && band.kind === "range" ? (
              // Em tela estreita, só o começo da faixa; o texto completo segue acima, escondido.
              <span aria-hidden className="block text-xs text-fg-muted md:text-sm lg:hidden">
                {fmt.formatNumber(band.from)}
              </span>
            ) : null}
            <span
              className={cn(
                "block text-sm font-medium text-fg tabular",
                crowded && "max-md:sr-only",
              )}
            >
              {fmt.formatInteger(band.rows)}
            </span>
          </span>
        </li>
      ))}
    </ol>
  );
}

function useColumnShape(
  column: ColumnProfile,
  rowCount: number,
  draw: (
    space: ShapeSpace,
    stacks: ReturnType<typeof bandStacks>,
  ) => ReturnType<typeof histogramShape>,
) {
  const rowsEach = useRowsEach(rowCount);
  const bands = useMemo(() => columnBands(column, rowCount), [column, rowCount]);
  const shape = useMemo(() => {
    const stacks = bandStacks(bands, rowsEach);
    return (space: ShapeSpace) => draw(space, stacks);
  }, [bands, rowsEach, draw]);
  return { bands, shape };
}

export function ColumnHistogram({ column, rowCount }: { column: ColumnProfile; rowCount: number }) {
  const { bands, shape } = useColumnShape(column, rowCount, histogramShape);
  return (
    <div>
      <FieldSlot shape={shape} className="h-[clamp(160px,24vh,300px)]" />
      <BandAxis column={column.name} bands={bands} />
    </div>
  );
}

/** Onde um valor cai na largura do violino, de 0 a 1. */
export function positionOf(value: number, bands: readonly Band[]): number | null {
  const index = bands.findIndex(
    (band) => band.kind === "range" && value >= band.from && value <= band.to,
  );
  const band = bands[index];
  if (band?.kind !== "range") return null;
  const inside = band.to > band.from ? (value - band.from) / (band.to - band.from) : 0.5;
  return (index + inside) / bands.length;
}

/** Uma linha vertical num valor calculado pelo servidor (quartis e mediana). */
function ValueMark({
  at,
  value,
  label,
  side,
  tall = false,
}: {
  at: number;
  value: string;
  label: string;
  side: "left" | "right";
  tall?: boolean;
}) {
  return (
    <div
      style={{ left: `${at * 100}%` }}
      className={cn("absolute bottom-0 border-l-2 border-fg", tall ? "top-0" : "top-15 md:top-12")}
    >
      <p
        className={cn(
          "absolute top-0 grid px-2 text-sm text-fg-muted max-md:w-24 max-md:text-xs md:whitespace-nowrap",
          side === "left" ? "right-0 text-right" : "left-0",
        )}
      >
        {label}
        <span className="type-display text-md text-fg tabular">{value}</span>
      </p>
    </div>
  );
}

const drawSmoothViolin = (space: ShapeSpace, stacks: ReturnType<typeof bandStacks>) =>
  violinShape(space, stacks, true);
const drawBars = (space: ShapeSpace, stacks: ReturnType<typeof bandStacks>) =>
  violinShape(space, stacks, false);

export function ColumnViolin({ column, rowCount }: { column: ColumnProfile; rowCount: number }) {
  const { t, fmt } = useI18n();
  // Só valores que são vizinhos na régua têm um contorno entre eles; categorias, não.
  const continuous = (column.histogram?.counts.length ?? 0) > 1;
  const { bands, shape } = useColumnShape(
    column,
    rowCount,
    continuous ? drawSmoothViolin : drawBars,
  );
  const { numeric } = column;
  const q1 = continuous && numeric ? positionOf(numeric.q1, bands) : null;
  const median = continuous && numeric ? positionOf(numeric.median, bands) : null;
  const q3 = continuous && numeric ? positionOf(numeric.q3, bands) : null;

  return (
    <div>
      <div className="relative pt-30 md:pt-26">
        <FieldSlot shape={shape} className="h-[clamp(190px,26vh,340px)]" />
        {numeric && q1 !== null ? (
          <ValueMark
            at={q1}
            side={q1 < 0.1 ? "right" : "left"}
            label={t("25% are below")}
            value={fmt.formatNumber(numeric.q1)}
          />
        ) : null}
        {numeric && median !== null ? (
          <ValueMark
            tall
            at={median}
            side={median > 0.75 ? "left" : "right"}
            label={t("half are below")}
            value={fmt.formatNumber(numeric.median)}
          />
        ) : null}
        {numeric && q3 !== null ? (
          <ValueMark
            at={q3}
            side={q3 > 0.85 ? "left" : "right"}
            label={t("75% are below")}
            value={fmt.formatNumber(numeric.q3)}
          />
        ) : null}
      </div>
      <BandAxis column={column.name} bands={bands} />
    </div>
  );
}

/** Miniatura das faixas: até 5 quadradinhos de altura, só para comparar formatos. */
export function BandThumbnail({ bands }: { bands: readonly Band[] }) {
  const highest = Math.max(...bands.map((band) => band.rows), 1);
  const width = 70 / bands.length;
  return (
    <svg viewBox="0 0 70 30" aria-hidden className="h-8 w-full" preserveAspectRatio="none">
      {bands.flatMap(({ rows }, column) =>
        Array.from(
          { length: rows > 0 ? Math.max(1, Math.round((rows / highest) * 5)) : 0 },
          (_, row) => (
            <rect
              key={`${column}-${row}`}
              x={column * width}
              y={30 - (row + 1) * 6}
              width={width - 1.2}
              height={4.8}
              fill="currentColor"
            />
          ),
        ),
      )}
    </svg>
  );
}
