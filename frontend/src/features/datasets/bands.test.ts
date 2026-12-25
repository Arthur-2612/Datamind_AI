import { describe, expect, it } from "vitest";

import { INK } from "@/components/field/shape";
import { ENGLISH } from "@/i18n";

import type { ColumnProfile } from "./api";
import { bandLabel, bandStacks, chartableColumns, columnBands } from "./bands";
import { positionOf } from "./column-field";

function column(overrides: Partial<ColumnProfile>): ColumnProfile {
  return {
    name: "col",
    kind: "numeric",
    dtype: "float64",
    missing: 0,
    missing_pct: 0,
    unique: 10,
    ...overrides,
  };
}

const price = column({
  name: "price",
  missing: 5,
  histogram: { edges: [0, 10, 20], counts: [60, 35] },
});
const city = column({
  name: "city",
  kind: "categorical",
  top_values: [
    { value: "Lisboa", count: 50 },
    { value: "Porto", count: 30 },
  ],
});
const date = column({
  name: "date",
  kind: "datetime",
  date_range: { min: "2026-01-01T00:00:00", max: "2026-03-31T00:00:00" },
});

const total = (bands: { rows: number }[]) => bands.reduce((sum, band) => sum + band.rows, 0);

describe("columnBands", () => {
  it.each([
    ["a numeric column", price, ["0 to 10", "10 to 20", "empty"]],
    ["a category with other values", city, ["Lisboa", "Porto", "others"]],
    ["a date column", date, ["Jan 1, 2026 to Mar 31, 2026"]],
    ["a column without a summary", column({ name: "note", kind: "text" }), ["filled in"]],
    ["a column with nothing in it", column({ missing: 100 }), ["empty"]],
  ])("accounts for every row of %s", (_name, profile, labels) => {
    const bands = columnBands(profile, 100);
    expect(bands.map((band) => bandLabel(band, ENGLISH))).toEqual(labels);
    expect(total(bands)).toBe(100);
  });
});

describe("bandStacks", () => {
  it("colors values from low to high and keeps empty cells off the scale", () => {
    expect(bandStacks(columnBands(price, 100), 1)).toEqual([
      { count: 60, tone: 0 },
      { count: 35, tone: 1 },
      { count: 5, tone: INK.text },
    ]);
  });

  it("scales rows down without losing a small group", () => {
    const counts = bandStacks(columnBands(price, 100), 10).map((stack) => stack.count);
    expect(counts).toEqual([6, 4, 1]);
  });
});

describe("chartableColumns", () => {
  it("offers numbers first, then categories, never dates", () => {
    expect(chartableColumns([date, city, price], 5).map((c) => c.name)).toEqual(["price", "city"]);
  });
});

describe("positionOf", () => {
  it("places a value inside its range, counting the empty band in the width", () => {
    const bands = columnBands(price, 100);
    expect(positionOf(0, bands)).toBe(0);
    expect(positionOf(5, bands)).toBeCloseTo(0.5 / 3);
    expect(positionOf(20, bands)).toBeCloseTo(2 / 3);
    expect(positionOf(99, bands)).toBeNull();
  });
});
