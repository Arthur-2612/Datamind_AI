"use client";

/**
 * Formulário de previsão de um registro, montado a partir do ``input_schema``
 * do modelo: um campo por coluna usada no treino.
 *
 * A tela não confere tipos sozinha: quem decide se um valor serve é o
 * servidor, e os problemas que ele devolve aparecem aqui, por coluna.
 */
import { CircleAlert } from "lucide-react";
import { useState } from "react";

import { describeError } from "@/components/states/error-state";
import { Button } from "@/components/ui/button";
import { FormField } from "@/components/ui/form-field";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { Spinner } from "@/components/ui/spinner";

import {
  inputProblems,
  usePredict,
  type FormValue,
  type InputColumn,
  type Model,
  type Prediction,
} from "./api";
import { useI18n, type I18n } from "@/i18n";

function hint(column: InputColumn, { t, fmt }: Pick<I18n, "t" | "fmt">): string | undefined {
  if (column.type === "number" && column.minimum != null && column.maximum != null) {
    return t("Seen in training: {min} to {max}.", {
      min: fmt.formatNumber(column.minimum),
      max: fmt.formatNumber(column.maximum),
    });
  }
  if (column.type === "category" && column.categories && column.categories.length > 0) {
    return t("For example {values}.", { values: column.categories.slice(0, 3).join(", ") });
  }
  return undefined;
}

/** Texto digitado -> valor enviado. Vazio vira "ausente" (null). */
function toValue(column: InputColumn, text: string): FormValue {
  const trimmed = text.trim();
  if (trimmed === "") return null;
  if (column.type === "boolean") return trimmed === "true";
  return trimmed;
}

export function PredictionResultView({ model, result }: { model: Model; result: Prediction }) {
  const { t, fmt } = useI18n();
  const value =
    typeof result.prediction === "number" ? fmt.formatNumber(result.prediction) : result.prediction;
  return (
    <div role="status" className="grid gap-4 rounded-xl border border-border bg-surface px-5 py-4">
      <div className="grid gap-0.5">
        <p className="text-sm text-fg-muted">
          {t("Predicted")} {model.target_column}
        </p>
        <p className="text-xl font-semibold text-fg tabular">{String(value ?? "—")}</p>
      </div>
      {result.probabilities.length > 0 ? (
        <dl className="grid gap-2" aria-label={t("Probability of each class")}>
          {result.probabilities.map((item) => (
            <div
              key={item.label}
              className="grid grid-cols-[minmax(5rem,10rem)_1fr_4rem] items-center gap-3"
            >
              <dt className="truncate text-fg">{item.label}</dt>
              <div aria-hidden className="h-2 overflow-hidden rounded-full bg-surface-raised">
                <div
                  className="h-full rounded-full bg-primary"
                  style={{ width: `${Math.max(item.probability * 100, 1)}%` }}
                />
              </div>
              <dd className="text-right text-fg tabular">
                {fmt.formatPercent(item.probability * 100)}
              </dd>
            </div>
          ))}
        </dl>
      ) : null}
      {result.warnings.length > 0 ? (
        <ul className="grid list-disc gap-1 pl-5 text-sm text-fg-muted">
          {result.warnings.map((warning) => (
            <li key={warning}>{warning}</li>
          ))}
        </ul>
      ) : null}
    </div>
  );
}

export function PredictionForm({ model }: { model: Model }) {
  const i18n = useI18n();
  const { t } = i18n;
  const [texts, setTexts] = useState<Record<string, string>>({});
  const predict = usePredict(model.id);
  const problems = predict.error ? inputProblems(predict.error) : [];

  function onSubmit(event: React.FormEvent) {
    event.preventDefault();
    const values = Object.fromEntries(
      model.input_schema.map((column) => [column.name, toValue(column, texts[column.name] ?? "")]),
    );
    predict.mutate(values);
  }

  return (
    <form onSubmit={onSubmit} aria-label={t("Predict one row")} className="grid gap-5">
      <div className="grid gap-4 sm:grid-cols-2">
        {model.input_schema.map((column) => (
          <FormField key={column.name} label={column.name} hint={hint(column, i18n)}>
            {(control) =>
              column.type === "boolean" ? (
                <Select
                  {...control}
                  value={texts[column.name] ?? ""}
                  onChange={(event) => setTexts({ ...texts, [column.name]: event.target.value })}
                >
                  <option value="">{t("Leave empty")}</option>
                  <option value="true">{t("Yes")}</option>
                  <option value="false">{t("No")}</option>
                </Select>
              ) : (
                <>
                  <Input
                    {...control}
                    inputMode={column.type === "number" ? "decimal" : undefined}
                    list={column.type === "category" ? `${control.id}-options` : undefined}
                    autoComplete="off"
                    value={texts[column.name] ?? ""}
                    onChange={(event) => setTexts({ ...texts, [column.name]: event.target.value })}
                  />
                  {column.type === "category" ? (
                    <datalist id={`${control.id}-options`}>
                      {column.categories?.map((category) => (
                        <option key={category} value={category} />
                      ))}
                    </datalist>
                  ) : null}
                </>
              )
            }
          </FormField>
        ))}
      </div>
      <p className="text-sm text-fg-muted">
        {t("Empty fields count as missing values and are filled in the same way as in training.")}
      </p>
      <Button type="submit" className="justify-self-start" disabled={predict.isPending}>
        {predict.isPending ? <Spinner /> : null}
        {t("Predict")}
      </Button>

      {predict.isError ? (
        <div
          role="alert"
          className="flex items-start gap-3 rounded-xl border border-danger/40 bg-danger-subtle px-5 py-4"
        >
          <CircleAlert aria-hidden className="mt-0.5 size-4 shrink-0 text-danger" />
          {problems.length > 0 ? (
            <ul className="grid gap-1 text-fg">
              {problems.map((problem) => (
                <li key={problem}>{problem}</li>
              ))}
            </ul>
          ) : (
            <p className="text-fg">{describeError(predict.error, t)}</p>
          )}
        </div>
      ) : predict.data ? (
        <PredictionResultView model={model} result={predict.data} />
      ) : null}
    </form>
  );
}
