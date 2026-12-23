import { render, screen, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { isPending, type ColumnProfile } from "./api";
import { ColumnProfiles } from "./column-profiles";
import { DatasetStatusBadge, datasetShape } from "./dataset-list";
import { cellText } from "./preview-table";
import { checkFile, fileExtension } from "./upload-dropzone";
import { ENGLISH } from "@/i18n";

const FORMATS = ["csv", "xlsx", "parquet", "json"];

function fileOf(name: string, size: number): File {
  const file = new File(["x"], name);
  // O tamanho real não importa para a regra; fixamos o valor para testar limites.
  Object.defineProperty(file, "size", { value: size });
  return file;
}

describe("fileExtension", () => {
  it.each([
    ["vendas.CSV", "csv"],
    ["relatorio.final.xlsx", "xlsx"],
    ["sem-extensao", ""],
  ])("%s -> %s", (name, expected) => {
    expect(fileExtension(name)).toBe(expected);
  });
});

describe("checkFile", () => {
  it("accepts a supported file within the limit", () => {
    expect(checkFile(fileOf("dados.csv", 10), FORMATS, 100, ENGLISH)).toBeNull();
  });

  it("rejects unsupported, empty and oversized files", () => {
    expect(checkFile(fileOf("notas.txt", 10), FORMATS, 100, ENGLISH)).toMatch(
      /not a supported file/,
    );
    expect(checkFile(fileOf("vazio.csv", 0), FORMATS, 100, ENGLISH)).toMatch(/is empty/);
    expect(checkFile(fileOf("grande.csv", 2048), FORMATS, 1024, ENGLISH)).toMatch(/limit is 1 KB/);
  });
});

describe("dataset status", () => {
  it("treats uploaded and processing as pending", () => {
    expect(isPending({ status: "uploaded" })).toBe(true);
    expect(isPending({ status: "processing" })).toBe(true);
    expect(isPending({ status: "ready" })).toBe(false);
    expect(isPending({ status: "failed" })).toBe(false);
  });

  it("labels each status", () => {
    render(
      <>
        <DatasetStatusBadge status="ready" />
        <DatasetStatusBadge status="processing" />
        <DatasetStatusBadge status="failed" />
      </>,
    );
    expect(screen.getByText("Ready")).toBeInTheDocument();
    expect(screen.getByText("Processing")).toBeInTheDocument();
    expect(screen.getByText("Failed")).toBeInTheDocument();
  });

  it("shows the shape only once it is known", () => {
    expect(datasetShape({ row_count: 1500, column_count: 4 }, ENGLISH.fmt)).toBe("1,500 × 4");
    expect(datasetShape({ row_count: null, column_count: null }, ENGLISH.fmt)).toBe("—");
  });
});

describe("ColumnProfiles", () => {
  const price: ColumnProfile = {
    name: "preco",
    kind: "numeric",
    dtype: "float64",
    missing: 1,
    missing_pct: 25,
    unique: 3,
    numeric: { mean: 14.25, std: 15.2, min: 2.25, q1: 5, median: 10.5, q3: 30, max: 30 },
    histogram: { edges: [2.25, 16.125, 30], counts: [2, 1] },
    top_values: null,
    date_range: null,
  };
  const category: ColumnProfile = {
    name: "categoria",
    kind: "categorical",
    dtype: "str",
    missing: 0,
    missing_pct: 0,
    unique: 2,
    numeric: null,
    histogram: null,
    top_values: [
      { value: "bebida", count: 2 },
      { value: "padaria", count: 2 },
    ],
    date_range: null,
  };

  it("shows the numbers computed by the server", () => {
    render(<ColumnProfiles columns={[price, category]} rowCount={4} />);

    const items = screen.getAllByRole("listitem");
    const priceItem = items.find((item) => within(item).queryByText("preco"));
    expect(priceItem).toBeDefined();
    const scope = within(priceItem as HTMLElement);
    expect(scope.getByText("Number")).toBeInTheDocument();
    expect(scope.getByText("14.25")).toBeInTheDocument();
    expect(scope.getByText(/1 empty \(25%\)/)).toBeInTheDocument();
    expect(scope.getByRole("img", { name: /Distribution of preco: 2 ranges/ })).toBeInTheDocument();

    const values = screen.getByRole("list", { name: "Most frequent values of categoria" });
    expect(within(values).getByText("bebida")).toBeInTheDocument();
    expect(screen.getByText(/2 distinct, none empty/)).toBeInTheDocument();
  });
});

describe("cellText", () => {
  it.each([
    [null, null],
    ["2026-01-10T00:00:00", "2026-01-10"],
    ["2026-01-10T08:30:00", "2026-01-10T08:30:00"],
    [12.5, "12.5"],
    [true, "true"],
  ])("%s -> %s", (value, expected) => {
    expect(cellText(value)).toBe(expected);
  });
});
