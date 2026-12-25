"use client";

/**
 * As linhas do dataset em bloco e, ao lado, as que um detector marcou. É o
 * desenho da análise rodando e do resultado de uma detecção de anomalias.
 */
import { useMemo } from "react";

import { rowsShape } from "@/components/field/data-shapes";
import { FieldSlot, useRowsEach } from "@/components/field/field";
import { toCells } from "@/components/field/scale";
import type { ShapeSpace } from "@/components/field/shape";
import { cn } from "@/lib/cn";

interface Group {
  rows: number;
  title: string;
  caption: string;
}

export function RowsField({
  main,
  aside,
  working = false,
}: {
  main: Group;
  aside?: Group | undefined;
  /** Um passo está rodando agora no servidor: a varredura passa pelas linhas. */
  working?: boolean;
}) {
  const rowsEach = useRowsEach(main.rows + (aside?.rows ?? 0));
  const usual = toCells(main.rows, rowsEach);
  const flagged = toCells(aside?.rows ?? 0, rowsEach);
  const shape = useMemo(
    () => (space: ShapeSpace) => rowsShape(space, { usual, flagged, working }),
    [usual, flagged, working],
  );
  const columns = cn(
    "grid gap-x-6",
    aside ? "grid-cols-[minmax(0,1fr)_minmax(6.5rem,0.28fr)]" : "grid-cols-1",
  );

  return (
    <figure className="grid gap-3">
      <FieldSlot shape={shape} className={cn(columns, "h-[clamp(220px,44vh,440px)] items-end")}>
        <div data-area="rows" className="h-full" />
        {aside ? <div data-area="flagged" className="h-3/5" /> : null}
      </FieldSlot>
      <figcaption className={columns}>
        {[main, aside].map((group) =>
          group ? (
            <span key={group.caption} className="grid content-start gap-0.5">
              <span className="type-display text-md text-fg tabular">{group.title}</span>
              <span className="text-sm text-fg-muted">{group.caption}</span>
            </span>
          ) : null,
        )}
      </figcaption>
    </figure>
  );
}
