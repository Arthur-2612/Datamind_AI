import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import {
  histogramShape,
  restShape,
  rowsShape,
  scatterShape,
  share,
  toStacks,
  violinShape,
} from "./data-shapes";
import { Field, inkIndex, REST_AFTER_MS } from "./engine";
import { glyphShape } from "./glyph-shape";
import { entranceShape, loadingShape, logoCells } from "./logo-shape";
import { MAX_CELLS, MAX_CELLS_SMALL_SCREEN, rowsPerCell, toCells } from "./scale";
import { INK, type Cell, type Rect, type ShapeSpace } from "./shape";

function space(overrides: Partial<ShapeSpace> = {}): ShapeSpace {
  return {
    width: 1200,
    height: 300,
    left: 40,
    top: 200,
    areas: {},
    small: false,
    windowWidth: 1440,
    windowHeight: 900,
    ...overrides,
  };
}

function expectInside(cells: Cell[], area: Rect) {
  for (const cell of cells) {
    expect(cell.x).toBeGreaterThanOrEqual(area.x);
    expect(cell.x).toBeLessThanOrEqual(area.x + area.width);
    expect(cell.y).toBeGreaterThanOrEqual(area.y);
    expect(cell.y).toBeLessThanOrEqual(area.y + area.height);
  }
}

describe("rowsPerCell", () => {
  it("draws one cell per row while they fit", () => {
    expect(rowsPerCell(0, MAX_CELLS)).toBe(1);
    expect(rowsPerCell(5_177, MAX_CELLS)).toBe(1);
  });

  it("grows in round steps and never passes the limit", () => {
    expect(rowsPerCell(5_177, MAX_CELLS_SMALL_SCREEN)).toBe(2);
    expect(rowsPerCell(60_000, MAX_CELLS)).toBe(10);
    // O maior dataset que o servidor aceita.
    expect(rowsPerCell(5_000_000, MAX_CELLS)).toBe(1_000);
    for (const rows of [6_001, 12_345, 999_999, 5_000_000]) {
      expect(rows / rowsPerCell(rows, MAX_CELLS)).toBeLessThanOrEqual(MAX_CELLS);
    }
  });
});

describe("toCells", () => {
  it("keeps something on screen for every non-empty group", () => {
    expect(toCells(0, 100)).toBe(0);
    expect(toCells(3, 100)).toBe(1);
    expect(toCells(250, 100)).toBe(3);
  });
});

describe("histogramShape and violinShape", () => {
  const counts = [12, 340, 900, 25, 0];

  it.each([
    ["histogram", histogramShape],
    ["violin", violinShape],
  ])("%s draws exactly the counted cells, inside its box", (_name, shape) => {
    const { cells } = shape(space(), toStacks(counts));
    expect(cells).toHaveLength(12 + 340 + 900 + 25);
    expectInside(cells, { x: 0, y: 0, width: 1200, height: 300 });
  });

  it("colors columns from low to high", () => {
    const { cells } = histogramShape(space(), toStacks([1, 1, 1]));
    expect(cells.map((cell) => cell.tone)).toEqual([0, 0.5, 1]);
  });

  it("shows a violin's bands with their exact counts, only the outline is smoothed", () => {
    const { cells } = violinShape(space(), toStacks(counts));
    const perBand = [0, 0.25, 0.5, 0.75, 1].map((t) => cells.filter((c) => c.tone === t).length);
    expect(perBand).toEqual(counts);
  });
});

describe("share", () => {
  it("splits a count by weight without losing or creating any", () => {
    expect(share(10, [1, 1, 1])).toEqual([4, 3, 3]);
    expect(share(7, [3, 1])).toEqual([5, 2]);
    expect(share(0, [1, 2])).toEqual([0, 0]);
    expect(share(5, [0, 0])).toEqual([3, 2]);
  });
});

describe("rowsShape", () => {
  const areas = {
    rows: { x: 0, y: 0, width: 600, height: 300 },
    flagged: { x: 640, y: 0, width: 150, height: 300 },
  };

  it("separates flagged rows from the usual ones", () => {
    const { cells } = rowsShape(space({ areas }), { usual: 5_125, flagged: 52, working: false });
    expect(cells).toHaveLength(5_177);
    expectInside(cells.slice(0, 5_125), areas.rows);
    expectInside(cells.slice(5_125), areas.flagged);
  });

  it("only moves while a step is running", () => {
    const idle = rowsShape(space({ areas }), { usual: 100, flagged: 0, working: false });
    expect(idle.live).toBe(false);
    expect(idle.tick).toBeUndefined();

    const working = rowsShape(space({ areas }), { usual: 100, flagged: 0, working: true });
    const before = working.cells.map((cell) => cell.tone);
    working.tick?.(1_000);
    expect(working.live).toBe(true);
    expect(working.cells.map((cell) => cell.tone)).not.toEqual(before);
  });
});

describe("scatterShape", () => {
  it("places points by their value, with zero at the bottom left", () => {
    const plot = { x: 50, y: 0, width: 400, height: 200 };
    const { cells } = scatterShape(
      space({ areas: { plot } }),
      [
        { x: 0, y: 0, tone: 0 },
        { x: 1, y: 1, tone: 1 },
      ],
      0,
    );
    expect(cells[0]).toMatchObject({ x: 50, y: 200 });
    expect(cells[1]).toMatchObject({ x: 450, y: 0 });
  });
});

describe("logo shapes", () => {
  it("draws the arc, the loose cells and, when asked, the chart line", () => {
    const parts = (withLine: boolean) => new Set(logoCells(60, withLine).map((cell) => cell.part));
    expect(parts(false)).toEqual(new Set(["arc", "loose"]));
    expect(parts(true)).toEqual(new Set(["arc", "loose", "line"]));
  });

  it("fits in the field, on large and small screens", () => {
    const square = { width: 420, height: 420 };
    for (const small of [false, true]) {
      expect(loadingShape(space({ ...square, small })).cells.length).toBeLessThanOrEqual(MAX_CELLS);
    }
    const giant = space({ width: 1100, height: 1100 });
    expect(entranceShape(giant).cells.length).toBeLessThanOrEqual(MAX_CELLS);
  });

  it("finishes the chart line within the 1.8 s the loading screen lasts", () => {
    const { cells } = loadingShape(space({ width: 420, height: 420 }));
    const line = cells.filter((cell) => cell.tone === INK.text);
    expect(line.length).toBeGreaterThan(20);
    expect(Math.max(...line.map((cell) => cell.delay ?? 0))).toBeLessThan(1_500);
  });
});

describe("glyphShape", () => {
  const agents = [
    "data_engineer",
    "data_analyst",
    "statistician",
    "anomaly_detector",
    "ml_engineer",
  ].map((name) => ({ name, ink: "light" as const }));

  it("draws all five specialists without passing the field capacity", () => {
    const areas = Object.fromEntries(
      agents.map(({ name }, i) => [name, { x: i * 200, y: 0, width: 160, height: 160 }]),
    );
    const { cells } = glyphShape(space({ areas }), agents);
    expect(cells.length).toBeGreaterThan(1_000);
    expect(cells.length).toBeLessThanOrEqual(MAX_CELLS);
  });

  it("skips an agent the screen has no place for", () => {
    expect(glyphShape(space(), agents).cells).toEqual([]);
  });
});

describe("Field", () => {
  let frames: FrameRequestCallback[] = [];
  let now = 0;
  const context = {
    setTransform: vi.fn(),
    clearRect: vi.fn(),
    fillRect: vi.fn(),
    fillStyle: "",
  };
  const colors = {
    ramp: Array.from({ length: 10 }, (_, i) => `#00000${i}`),
    text: "#ffffff",
    light: "#eeeeee",
    dark: "#111111",
  };

  function run(milliseconds: number) {
    for (let elapsed = 0; elapsed < milliseconds; elapsed += 1000 / 60) {
      now += 1000 / 60;
      const due = frames;
      frames = [];
      for (const callback of due) callback(now);
    }
  }

  function newField() {
    const field = new Field(
      document.createElement("canvas"),
      context as unknown as CanvasRenderingContext2D,
      50,
    );
    field.resize(800, 600, 1);
    field.setColors(colors);
    return field;
  }

  beforeEach(() => {
    frames = [];
    now = 0;
    vi.spyOn(performance, "now").mockImplementation(() => now);
    vi.stubGlobal("requestAnimationFrame", (callback: FrameRequestCallback) =>
      frames.push(callback),
    );
    vi.stubGlobal("cancelAnimationFrame", () => (frames = []));
    context.fillRect.mockClear();
  });
  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  const oneCell = { cells: [{ x: 100, y: 50, size: 10, tone: 1 }], sway: 0 };

  it("carries cells to their place and then stops on its own", () => {
    const field = newField();
    field.setShape(oneCell, 200, 100);
    run(REST_AFTER_MS + 200);
    const [x, y, width] = context.fillRect.mock.lastCall as number[];
    expect(x).toBeCloseTo(295, 0);
    expect(y).toBeCloseTo(145, 0);
    expect(width).toBeCloseTo(10, 0);
    expect(frames).toHaveLength(0);
  });

  it("wakes up when the person acts", () => {
    const field = newField();
    field.setShape(oneCell, 0, 0);
    run(REST_AFTER_MS + 200);
    field.setPointer({ x: 110, y: 50 });
    expect(frames).toHaveLength(1);
  });

  it("keeps moving while the shape is live", () => {
    const field = newField();
    field.setShape({ ...oneCell, live: true }, 0, 0);
    run(REST_AFTER_MS * 2);
    expect(frames).toHaveLength(1);
  });

  it("follows the page scroll without springing", () => {
    const field = newField();
    field.setShape(oneCell, 200, 100);
    run(REST_AFTER_MS + 200);
    field.moveTo(200, 40);
    run(20);
    expect((context.fillRect.mock.lastCall as number[])[1]).toBeCloseTo(85, 0);
  });

  it("draws the finished shape at once when motion is off", () => {
    const field = newField();
    field.setStill(true);
    frames = [];
    field.setShape(oneCell, 200, 100);
    expect(context.fillRect).toHaveBeenLastCalledWith(295, 145, 10, 10);
    field.ripple(1, 1, 6);
    expect(frames).toHaveLength(0);
  });
});

describe("inkIndex", () => {
  it("maps tones to the ramp and the fixed inks", () => {
    expect([0, 0.5, 1].map(inkIndex)).toEqual([0, 4, 9]);
    expect([INK.text, INK.light, INK.dark].map(inkIndex)).toEqual([10, 11, 12]);
  });
});

describe("restShape", () => {
  it("stays out of the data scale's top colors on small screens", () => {
    const { cells } = restShape(space({ width: 390, height: 800, small: true }));
    expect(cells.length).toBeLessThan(100);
    expect(Math.max(...cells.map((cell) => cell.tone))).toBeLessThan(0.3);
  });
});
