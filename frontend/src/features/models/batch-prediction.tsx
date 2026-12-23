"use client";

/**
 * Previsão de um arquivo CSV inteiro. O servidor confere cada linha, roda o
 * modelo e devolve o mesmo arquivo com as colunas de previsão no fim.
 */
import { CircleAlert, Download, FileUp } from "lucide-react";
import { useRef, useState } from "react";

import { describeError } from "@/components/states/error-state";
import { Button } from "@/components/ui/button";
import { Spinner } from "@/components/ui/spinner";

import { inputProblems, usePredictFile, type Model } from "./api";
import { useI18n } from "@/i18n";

function saveText(text: string, name: string) {
  const url = URL.createObjectURL(new Blob([text], { type: "text/csv;charset=utf-8" }));
  const link = document.createElement("a");
  link.href = url;
  link.download = name;
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 0);
}

export function BatchPrediction({ model }: { model: Model }) {
  const { t, fmt } = useI18n();
  const inputRef = useRef<HTMLInputElement>(null);
  const [file, setFile] = useState<File | null>(null);
  const predict = usePredictFile(model.id);
  const problems = predict.error ? inputProblems(predict.error) : [];

  return (
    <div className="grid gap-4">
      <p className="text-fg-muted">
        {t("A CSV file with a header row and these columns:")}{" "}
        <span className="text-fg">{model.features.join(", ")}</span>
        {t(". Other columns are kept in the result and ignored by the model.")}
      </p>
      <div className="flex flex-wrap items-center gap-3">
        <Button variant="secondary" onClick={() => inputRef.current?.click()}>
          <FileUp aria-hidden />
          {t("Choose CSV")}
        </Button>
        <span className="truncate text-sm text-fg-muted">
          {file ? file.name : t("No file chosen")}
        </span>
        <input
          ref={inputRef}
          type="file"
          accept=".csv,text/csv"
          className="sr-only"
          tabIndex={-1}
          aria-label={t("CSV file to predict")}
          onChange={(event) => {
            setFile(event.target.files?.[0] ?? null);
            predict.reset();
            event.target.value = "";
          }}
        />
      </div>
      <Button
        className="justify-self-start"
        disabled={!file || predict.isPending}
        onClick={() => file && predict.mutate(file)}
      >
        {predict.isPending ? <Spinner /> : null}
        {t("Predict file")}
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
        <div
          role="status"
          className="grid gap-3 rounded-xl border border-border bg-surface px-5 py-4"
        >
          <p className="text-fg">
            {t("Predicted")} {fmt.formatInteger(predict.data.rows)}{" "}
            {predict.data.rows === 1 ? "row" : "rows"}.
          </p>
          {predict.data.warnings.length > 0 ? (
            <ul className="grid list-disc gap-1 pl-5 text-sm text-fg-muted">
              {predict.data.warnings.map((warning) => (
                <li key={warning}>{warning}</li>
              ))}
            </ul>
          ) : null}
          <Button
            variant="secondary"
            className="justify-self-start"
            onClick={() => saveText(predict.data.csv, predict.data.file_name)}
          >
            <Download aria-hidden />
            {t("Download predictions")}
          </Button>
        </div>
      ) : null}
    </div>
  );
}
