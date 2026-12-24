"use client";

/**
 * Campos de cada operação de limpeza (as escolhas dentro de um passo).
 *
 * ``StepFields`` escolhe os campos pelo tipo da operação; cada campo muda só o
 * passo dele e devolve o passo novo por ``onChange``.
 */
import { useState } from "react";

import { FormField } from "@/components/ui/form-field";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { useI18n } from "@/i18n";

import type { CleaningOperation } from "./api";
import { isTextColumn, parseFillValue, type StepColumn } from "./cleaning";

interface StepFieldsProps {
  step: CleaningOperation;
  columns: StepColumn[];
  onChange: (step: CleaningOperation) => void;
}

export function StepFields({ step, columns, onChange }: StepFieldsProps) {
  const { t } = useI18n();
  switch (step.operation) {
    case "remove_duplicate_rows":
      return null;
    case "remove_rows_with_empty":
      return (
        <ColumnChoice
          legend={t("Look for empty cells in")}
          emptyMeans={t("Any column")}
          columns={columns}
          chosen={step.columns ?? []}
          onChange={(chosen) => onChange({ ...step, columns: chosen })}
        />
      );
    case "remove_columns":
      return (
        <ColumnChoice
          legend={t("Columns to remove")}
          columns={columns}
          chosen={step.columns}
          onChange={(chosen) => onChange({ ...step, columns: chosen })}
        />
      );
    case "trim_text":
      return (
        <ColumnChoice
          legend={t("Text columns")}
          emptyMeans={t("Every text column")}
          columns={columns.filter(isTextColumn)}
          chosen={step.columns ?? []}
          onChange={(chosen) => onChange({ ...step, columns: chosen })}
        />
      );
    case "convert_type":
      return (
        <div className="grid gap-3 sm:grid-cols-2">
          <ColumnSelect
            columns={columns}
            value={step.column}
            onChange={(column) => onChange({ ...step, column })}
          />
          <FormField
            label={t("New type")}
            hint={
              step.to === "date"
                ? t("Only dates like 2026-01-31 convert; others become empty.")
                : t("Values that do not convert become empty and are counted.")
            }
          >
            {(control) => (
              <Select
                {...control}
                value={step.to}
                onChange={(event) =>
                  onChange({ ...step, to: event.target.value as typeof step.to })
                }
              >
                <option value="number">{t("Number")}</option>
                <option value="date">{t("Date")}</option>
                <option value="text">{t("Text")}</option>
              </Select>
            )}
          </FormField>
        </div>
      );
    case "fill_empty":
      return <FillFields step={step} columns={columns} onChange={onChange} />;
  }
}

function FillFields({
  step,
  columns,
  onChange,
}: {
  step: Extract<CleaningOperation, { operation: "fill_empty" }>;
  columns: StepColumn[];
  onChange: (step: CleaningOperation) => void;
}) {
  const { t } = useI18n();
  const kind = columns.find((c) => c.name === step.column)?.kind ?? "text";
  const numeric = kind === "numeric";
  const [text, setText] = useState(
    step.value === null || step.value === undefined ? "" : String(step.value),
  );

  return (
    <div className="grid gap-3 sm:grid-cols-3">
      <ColumnSelect
        columns={columns}
        value={step.column}
        onChange={(column) => {
          const nextKind = columns.find((c) => c.name === column)?.kind;
          // Média e mediana só existem para números.
          const method =
            nextKind !== "numeric" && (step.method === "mean" || step.method === "median")
              ? "most_common"
              : step.method;
          setText("");
          onChange({ operation: "fill_empty", column, method, value: null });
        }}
      />
      <FormField label={t("Fill with")}>
        {(control) => (
          <Select
            {...control}
            value={step.method}
            onChange={(event) => {
              const method = event.target.value as typeof step.method;
              setText("");
              onChange({ ...step, method, value: null });
            }}
          >
            {numeric ? <option value="mean">{t("The mean")}</option> : null}
            {numeric ? <option value="median">{t("The median")}</option> : null}
            <option value="most_common">{t("The most common value")}</option>
            <option value="value">{t("A value I type")}</option>
          </Select>
        )}
      </FormField>
      {step.method === "value" ? (
        kind === "boolean" ? (
          <FormField label={t("Value")}>
            {(control) => (
              <Select
                {...control}
                value={text}
                onChange={(event) => {
                  setText(event.target.value);
                  onChange({ ...step, value: parseFillValue(event.target.value, kind) });
                }}
              >
                <option value="">{t("Choose")}</option>
                <option value="true">{t("true")}</option>
                <option value="false">{t("false")}</option>
              </Select>
            )}
          </FormField>
        ) : (
          <FormField
            label={t("Value")}
            hint={kind === "datetime" ? t("A date like 2026-01-31.") : undefined}
          >
            {(control) => (
              <Input
                {...control}
                type={numeric ? "number" : kind === "datetime" ? "date" : "text"}
                inputMode={numeric ? "decimal" : undefined}
                value={text}
                onChange={(event) => {
                  setText(event.target.value);
                  onChange({ ...step, value: parseFillValue(event.target.value, kind) });
                }}
              />
            )}
          </FormField>
        )
      ) : null}
    </div>
  );
}

function ColumnSelect({
  columns,
  value,
  onChange,
}: {
  columns: StepColumn[];
  value: string;
  onChange: (column: string) => void;
}) {
  const { t } = useI18n();
  return (
    <FormField label={t("Column")}>
      {(control) => (
        <Select {...control} value={value} onChange={(event) => onChange(event.target.value)}>
          {columns.some((c) => c.name === value) ? null : <option value="">{t("Choose")}</option>}
          {columns.map((c) => (
            <option key={c.name} value={c.name}>
              {c.name}
            </option>
          ))}
        </Select>
      )}
    </FormField>
  );
}

function ColumnChoice({
  legend,
  emptyMeans,
  columns,
  chosen,
  onChange,
}: {
  legend: string;
  /** O que acontece sem nenhuma coluna marcada; sem isso, marcar é obrigatório. */
  emptyMeans?: string;
  columns: StepColumn[];
  chosen: readonly string[];
  onChange: (chosen: string[]) => void;
}) {
  const { t } = useI18n();
  const selected = new Set(chosen);
  return (
    <fieldset className="grid gap-2">
      <legend className="mb-1 text-sm font-medium text-fg">
        {legend}
        {emptyMeans ? (
          <span className="font-normal text-fg-muted">
            {" "}
            {t("(none marked:")} {emptyMeans.toLowerCase()})
          </span>
        ) : null}
      </legend>
      {columns.length === 0 ? (
        <p className="text-sm text-fg-muted">
          {t("There are no columns of this kind at this step.")}
        </p>
      ) : (
        <div className="flex flex-wrap gap-x-5 gap-y-2">
          {columns.map((c) => (
            <label key={c.name} className="flex items-center gap-2 text-fg">
              <input
                type="checkbox"
                className="accent-primary"
                checked={selected.has(c.name)}
                onChange={(event) =>
                  onChange(
                    event.target.checked
                      ? [...chosen, c.name]
                      : chosen.filter((name) => name !== c.name),
                  )
                }
              />
              {c.name}
            </label>
          ))}
        </div>
      )}
    </fieldset>
  );
}
