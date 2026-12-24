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
  newStep,
  OPERATION_LABEL,
  OPERATION_NAMES,
  stepProblem,
  type OperationName,
  type StepColumn,
} from "./cleaning";
import { StepFields } from "./cleaning-fields";
import { useI18n } from "@/i18n";

interface CleaningEditorProps {
  datasetId: string;
  /** Versões prontas, da mais nova para a mais antiga. */
  versions: readonly DatasetVersion[];
  /** Número que a versão nova vai receber. */
  nextNumber: number;
  onClose: () => void;
}

export function CleaningEditor({ datasetId, versions, nextNumber, onClose }: CleaningEditorProps) {
  const { t } = useI18n();
  const [baseNumber, setBaseNumber] = useState(versions[0]?.version_number ?? 1);
  const base = useDatasetVersion(datasetId, baseNumber);

  return (
    <section
      aria-labelledby="cleaning-heading"
      className="grid gap-5 rounded-xl border border-border bg-surface p-5"
    >
      <div className="grid gap-1">
        <h3 id="cleaning-heading" className="font-semibold text-fg">
          {t("Clean data into version")} {nextNumber}
        </h3>
        <p className="text-sm text-fg-muted">
          {t("The steps run in order on a copy. The version you start from stays as it is.")}
        </p>
      </div>
      {versions.length > 1 ? (
        <FormField label={t("Start from")} className="max-w-xs">
          {(control) => (
            <Select
              {...control}
              value={baseNumber}
              onChange={(event) => setBaseNumber(Number(event.target.value))}
            >
              {versions.map((v, i) => (
                <option key={v.id} value={v.version_number}>
                  {t("Version")} {v.version_number}
                  {i === 0 ? ` (${t("current")})` : ""}
                </option>
              ))}
            </Select>
          )}
        </FormField>
      ) : null}
      {base.isPending ? (
        <LoadingState label={t("Loading the columns")} rows={3} />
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
  const { t, fmt } = useI18n();
  const clean = useCleanDataset(datasetId);
  const profile = base.profile!;
  const baseColumns: StepColumn[] = profile.columns.map((c) => ({ name: c.name, kind: c.kind }));
  const [steps, setSteps] = useState<CleaningOperation[]>([]);
  const [adding, setAdding] = useState<OperationName>("remove_duplicate_rows");
  const [reviewing, setReviewing] = useState(false);
  const [problems, setProblems] = useState<string[]>([]);

  const problemsByStep = steps.map((step, i) =>
    stepProblem(step, columnsAt(baseColumns, steps, i), { t, fmt }),
  );
  const ready = steps.length > 0 && problemsByStep.every((p) => p === null);

  function update(index: number, step: CleaningOperation) {
    setSteps((current) => current.map((s, i) => (i === index ? step : s)));
    setProblems([]);
  }

  function remove(index: number) {
    setSteps((current) => current.filter((_, i) => i !== index));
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
      toast.success(t("Cleaning started"), {
        description: t("Version {nextNumber} appears in the list when it is ready.", {
          nextNumber,
        }),
      });
      onClose();
    } catch (error) {
      const found = error instanceof ApiError ? error.details.problems : undefined;
      if (Array.isArray(found)) {
        // Receita recusada: fecha o diálogo e mostra os problemas no editor.
        setProblems(found.map(String));
        return;
      }
      toast.error(t("The cleaning could not start"), { description: describeError(error, t) });
      throw error;
    }
  }

  return (
    <div className="grid gap-5">
      {steps.length === 0 ? (
        <p className="rounded-md border border-dashed border-border px-4 py-6 text-center text-fg-muted">
          {t("No steps yet. Choose what to do first and add it.")}
        </p>
      ) : (
        <ol className="grid gap-3">
          {steps.map((step, i) => (
            <StepCard
              key={i}
              number={i + 1}
              step={step}
              columns={columnsAt(baseColumns, steps, i)}
              // Os números do perfil só valem antes de qualquer passo mudar os dados.
              fact={i === 0 ? baseFact(step, profile, base.version_number, { t, fmt }) : null}
              problem={problemsByStep[i] ?? null}
              onChange={(next) => update(i, next)}
              onRemove={() => remove(i)}
            />
          ))}
        </ol>
      )}

      <AddStep value={adding} onValueChange={setAdding} onAdd={add} />

      {problems.length > 0 ? <RejectedProblems problems={problems} /> : null}

      <div className="flex flex-wrap gap-3">
        <Button disabled={!ready || clean.isPending} onClick={() => setReviewing(true)}>
          {t("Review cleaning")}
        </Button>
        <Button variant="secondary" onClick={onClose}>
          {t("Cancel")}
        </Button>
      </div>

      <ConfirmationDialog
        open={reviewing}
        onOpenChange={setReviewing}
        title={t("Create version {nextNumber}?", { nextNumber })}
        description={t(
          "These steps run in this order on version {version_number}, which stays as it is.",
          { version_number: base.version_number },
        )}
        confirmLabel={t("Create version {nextNumber}", { nextNumber })}
        onConfirm={submit}
      >
        <ol className="list-decimal pl-5 text-fg">
          {steps.map((step, i) => (
            <li key={i}>{describeStep(step, { t, fmt })}</li>
          ))}
        </ol>
      </ConfirmationDialog>
    </div>
  );
}

/** Um passo da receita: título, campos, número do perfil e problema, se houver. */
function StepCard({
  number,
  step,
  columns,
  fact,
  problem,
  onChange,
  onRemove,
}: {
  number: number;
  step: CleaningOperation;
  columns: StepColumn[];
  fact: string | null;
  problem: string | null;
  onChange: (step: CleaningOperation) => void;
  onRemove: () => void;
}) {
  const { t } = useI18n();
  return (
    <li className="grid gap-3 rounded-md border border-border p-4">
      <div className="flex items-center justify-between gap-3">
        <h4 className="font-medium text-fg">
          {t("Step")} {number}: {t(OPERATION_LABEL[step.operation])}
        </h4>
        <Button
          variant="ghost"
          size="sm"
          aria-label={t("Remove step {value}", { value: number })}
          onClick={onRemove}
        >
          <Trash2 aria-hidden />
        </Button>
      </div>
      <StepFields step={step} columns={columns} onChange={onChange} />
      {fact ? <p className="text-sm text-fg-muted">{fact}</p> : null}
      {problem ? <p className="text-sm text-warning">{problem}</p> : null}
    </li>
  );
}

function AddStep({
  value,
  onValueChange,
  onAdd,
}: {
  value: OperationName;
  onValueChange: (name: OperationName) => void;
  onAdd: () => void;
}) {
  const { t } = useI18n();
  return (
    <div className="flex flex-wrap items-end gap-3">
      <FormField label={t("Next step")} className="min-w-60">
        {(control) => (
          <Select
            {...control}
            value={value}
            onChange={(event) => onValueChange(event.target.value as OperationName)}
          >
            {OPERATION_NAMES.map((name) => (
              <option key={name} value={name}>
                {t(OPERATION_LABEL[name])}
              </option>
            ))}
          </Select>
        )}
      </FormField>
      <Button variant="secondary" onClick={onAdd}>
        <Plus aria-hidden />
        {t("Add step")}
      </Button>
    </div>
  );
}

/** A receita que o servidor recusou: nada foi gravado. */
function RejectedProblems({ problems }: { problems: string[] }) {
  const { t } = useI18n();
  return (
    <div
      role="alert"
      className="flex items-start gap-3 rounded-xl border border-danger/40 bg-danger-subtle px-4 py-3"
    >
      <CircleAlert aria-hidden className="mt-0.5 size-4 shrink-0 text-danger" />
      <div className="grid gap-1">
        <p className="font-medium text-fg">{t("The cleaning was not saved")}</p>
        <ul className="list-disc pl-5 text-fg-muted">
          {problems.map((problem) => (
            <li key={problem}>{problem}</li>
          ))}
        </ul>
      </div>
    </div>
  );
}
