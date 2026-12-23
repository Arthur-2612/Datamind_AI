"use client";

/**
 * Editor da receita de limpeza (ADR-0020).
 *
 * A pessoa escolhe a versão de partida e monta os passos em ordem. Antes de
 * enviar, um diálogo repete a receita em frases e avisa que a versão de
 * partida não muda. Se o servidor recusar a receita, os problemas aparecem
 * aqui, passo a passo, e nada foi gravado.
 */
import { CircleAlert, Plus, Trash2 } from "lucide-react";
import { useState } from "react";

import { ConfirmationDialog } from "@/components/states/confirmation-dialog";
import { describeError, ErrorState } from "@/components/states/error-state";
import { LoadingState } from "@/components/states/loading-state";
import { Button } from "@/components/ui/button";
import { FormField } from "@/components/ui/form-field";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { toast } from "@/components/ui/toaster";
import { ApiError } from "@/services/api-client";

import {
  useCleanDataset,
  useDatasetVersion,
  type CleaningOperation,
  type DatasetVersion,
  type DatasetVersionDetail,
} from "./api";
import {
  baseFact,
  columnsAt,
  describeStep,
  isTextColumn,
  newStep,
  OPERATION_LABEL,
  OPERATION_NAMES,
  parseFillValue,
  stepProblem,
  type OperationName,
  type StepColumn,
} from "./cleaning";

interface CleaningEditorProps {
  datasetId: string;
  /** Versões prontas, da mais nova para a mais antiga. */
  versions: readonly DatasetVersion[];
  /** Número que a versão nova vai receber. */
  nextNumber: number;
  onClose: () => void;
}

export function CleaningEditor({ datasetId, versions, nextNumber, onClose }: CleaningEditorProps) {
  const [baseNumber, setBaseNumber] = useState(versions[0]?.version_number ?? 1);
  const base = useDatasetVersion(datasetId, baseNumber);

  return (
    <section
      aria-labelledby="cleaning-heading"
      className="grid gap-5 rounded-xl border border-border bg-surface p-5"
    >
      <div className="grid gap-1">
        <h3 id="cleaning-heading" className="font-semibold text-fg">
          Clean data into version {nextNumber}
        </h3>
        <p className="text-sm text-fg-muted">
          The steps run in order on a copy. The version you start from stays as it is.
        </p>
      </div>
      {versions.length > 1 ? (
        <FormField label="Start from" className="max-w-xs">
          {(control) => (
            <Select
              {...control}
              value={baseNumber}
              onChange={(event) => setBaseNumber(Number(event.target.value))}
            >
              {versions.map((v, i) => (
                <option key={v.id} value={v.version_number}>
                  Version {v.version_number}
                  {i === 0 ? " (current)" : ""}
                </option>
              ))}
            </Select>
          )}
        </FormField>
      ) : null}
      {base.isPending ? (
        <LoadingState label="Loading the columns" rows={3} />
      ) : base.isError || !base.data.profile ? (
        <ErrorState error={base.error} onRetry={() => base.refetch()} retrying={base.isFetching} />
      ) : (
        // A chave refaz a receita quando a base muda: as colunas podem ser outras.
        <Recipe
          key={baseNumber}
          datasetId={datasetId}
          base={base.data}
          nextNumber={nextNumber}
          onClose={onClose}
        />
      )}
    </section>
  );
}

function Recipe({
  datasetId,
  base,
  nextNumber,
  onClose,
}: {
  datasetId: string;
  base: DatasetVersionDetail;
  nextNumber: number;
  onClose: () => void;
}) {
  const clean = useCleanDataset(datasetId);
  const profile = base.profile!;
  const baseColumns: StepColumn[] = profile.columns.map((c) => ({ name: c.name, kind: c.kind }));
  const [steps, setSteps] = useState<CleaningOperation[]>([]);
  const [adding, setAdding] = useState<OperationName>("remove_duplicate_rows");
  const [reviewing, setReviewing] = useState(false);
  const [problems, setProblems] = useState<string[]>([]);

  const problemsByStep = steps.map((step, i) =>
    stepProblem(step, columnsAt(baseColumns, steps, i)),
  );
  const ready = steps.length > 0 && problemsByStep.every((p) => p === null);

  function update(index: number, step: CleaningOperation) {
    setSteps((current) => current.map((s, i) => (i === index ? step : s)));
    setProblems([]);
  }

  function add() {
    setSteps((current) => [
      ...current,
      newStep(adding, columnsAt(baseColumns, current, current.length)),
    ]);
    setProblems([]);
  }

  async function submit() {
    try {
      await clean.mutateAsync({ base_version: base.version_number, operations: steps });
      toast.success("Cleaning started", {
        description: `Version ${nextNumber} appears in the list when it is ready.`,
      });
      onClose();
    } catch (error) {
      const found = error instanceof ApiError ? error.details.problems : undefined;
      if (Array.isArray(found)) {
        // Receita recusada: fecha o diálogo e mostra os problemas no editor.
        setProblems(found.map(String));
        return;
      }
      toast.error("The cleaning could not start", { description: describeError(error) });
      throw error;
    }
  }

  return (
    <div className="grid gap-5">
      {steps.length === 0 ? (
        <p className="rounded-md border border-dashed border-border px-4 py-6 text-center text-fg-muted">
          No steps yet. Choose what to do first and add it.
        </p>
      ) : (
        <ol className="grid gap-3">
          {steps.map((step, i) => (
            <li key={i} className="grid gap-3 rounded-md border border-border p-4">
              <div className="flex items-center justify-between gap-3">
                <h4 className="font-medium text-fg">
                  Step {i + 1}: {OPERATION_LABEL[step.operation]}
                </h4>
                <Button
                  variant="ghost"
                  size="sm"
                  aria-label={`Remove step ${i + 1}`}
                  onClick={() => {
                    setSteps((current) => current.filter((_, j) => j !== i));
                    setProblems([]);
                  }}
                >
                  <Trash2 aria-hidden />
                </Button>
              </div>
              <StepFields
                step={step}
                columns={columnsAt(baseColumns, steps, i)}
                onChange={(next) => update(i, next)}
              />
              {/* Os números do perfil só valem antes de qualquer passo mudar os dados. */}
              {i === 0 ? <Fact text={baseFact(step, profile, base.version_number)} /> : null}
              {problemsByStep[i] ? (
                <p className="text-sm text-warning">{problemsByStep[i]}</p>
              ) : null}
            </li>
          ))}
        </ol>
      )}

      <div className="flex flex-wrap items-end gap-3">
        <FormField label="Next step" className="min-w-60">
          {(control) => (
            <Select
              {...control}
              value={adding}
              onChange={(event) => setAdding(event.target.value as OperationName)}
            >
              {OPERATION_NAMES.map((name) => (
                <option key={name} value={name}>
                  {OPERATION_LABEL[name]}
                </option>
              ))}
            </Select>
          )}
        </FormField>
        <Button variant="secondary" onClick={add}>
          <Plus aria-hidden />
          Add step
        </Button>
      </div>

      {problems.length > 0 ? (
        <div
          role="alert"
          className="flex items-start gap-3 rounded-xl border border-danger/40 bg-danger-subtle px-4 py-3"
        >
          <CircleAlert aria-hidden className="mt-0.5 size-4 shrink-0 text-danger" />
          <div className="grid gap-1">
            <p className="font-medium text-fg">The cleaning was not saved</p>
            <ul className="list-disc pl-5 text-fg-muted">
              {problems.map((problem) => (
                <li key={problem}>{problem}</li>
              ))}
            </ul>
          </div>
        </div>
      ) : null}

      <div className="flex flex-wrap gap-3">
        <Button disabled={!ready || clean.isPending} onClick={() => setReviewing(true)}>
          Review cleaning
        </Button>
        <Button variant="secondary" onClick={onClose}>
          Cancel
        </Button>
      </div>

      <ConfirmationDialog
        open={reviewing}
        onOpenChange={setReviewing}
        title={`Create version ${nextNumber}?`}
        description={`These steps run in this order on version ${base.version_number}, which stays as it is.`}
        confirmLabel={`Create version ${nextNumber}`}
        onConfirm={submit}
      >
        <ol className="list-decimal pl-5 text-fg">
          {steps.map((step, i) => (
            <li key={i}>{describeStep(step)}</li>
          ))}
        </ol>
      </ConfirmationDialog>
    </div>
  );
}

function Fact({ text }: { text: string | null }) {
  return text ? <p className="text-sm text-fg-muted">{text}</p> : null;
}

// --- Campos de cada operação -------------------------------------------------

interface StepFieldsProps {
  step: CleaningOperation;
  columns: StepColumn[];
  onChange: (step: CleaningOperation) => void;
}

function StepFields({ step, columns, onChange }: StepFieldsProps) {
  switch (step.operation) {
    case "remove_duplicate_rows":
      return null;
    case "remove_rows_with_empty":
      return (
        <ColumnChoice
          legend="Look for empty cells in"
          emptyMeans="Any column"
          columns={columns}
          chosen={step.columns ?? []}
          onChange={(chosen) => onChange({ ...step, columns: chosen })}
        />
      );
    case "remove_columns":
      return (
        <ColumnChoice
          legend="Columns to remove"
          columns={columns}
          chosen={step.columns}
          onChange={(chosen) => onChange({ ...step, columns: chosen })}
        />
      );
    case "trim_text":
      return (
        <ColumnChoice
          legend="Text columns"
          emptyMeans="Every text column"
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
            label="New type"
            hint={
              step.to === "date"
                ? "Only dates like 2026-01-31 convert; others become empty."
                : "Values that do not convert become empty and are counted."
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
                <option value="number">Number</option>
                <option value="date">Date</option>
                <option value="text">Text</option>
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
      <FormField label="Fill with">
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
            {numeric ? <option value="mean">The mean</option> : null}
            {numeric ? <option value="median">The median</option> : null}
            <option value="most_common">The most common value</option>
            <option value="value">A value I type</option>
          </Select>
        )}
      </FormField>
      {step.method === "value" ? (
        kind === "boolean" ? (
          <FormField label="Value">
            {(control) => (
              <Select
                {...control}
                value={text}
                onChange={(event) => {
                  setText(event.target.value);
                  onChange({ ...step, value: parseFillValue(event.target.value, kind) });
                }}
              >
                <option value="">Choose</option>
                <option value="true">true</option>
                <option value="false">false</option>
              </Select>
            )}
          </FormField>
        ) : (
          <FormField
            label="Value"
            hint={kind === "datetime" ? "A date like 2026-01-31." : undefined}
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
  return (
    <FormField label="Column">
      {(control) => (
        <Select {...control} value={value} onChange={(event) => onChange(event.target.value)}>
          {columns.some((c) => c.name === value) ? null : <option value="">Choose</option>}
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
  const selected = new Set(chosen);
  return (
    <fieldset className="grid gap-2">
      <legend className="mb-1 text-sm font-medium text-fg">
        {legend}
        {emptyMeans ? (
          <span className="font-normal text-fg-muted">
            {" "}
            (none marked: {emptyMeans.toLowerCase()})
          </span>
        ) : null}
      </legend>
      {columns.length === 0 ? (
        <p className="text-sm text-fg-muted">There are no columns of this kind at this step.</p>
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
