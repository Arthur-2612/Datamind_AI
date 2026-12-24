"use client";

/**
 * Formulário para iniciar uma análise de um dataset pronto.
 *
 * A pergunta em texto livre só aparece quando o servidor tem um modelo de
 * linguagem configurado: sem ele, o plano é sempre um modelo fixo (template)
 * e uma pergunta não teria quem a lesse.
 *
 * Em "Machine learning", a pessoa escolhe a coluna a prever (alvo). Sem alvo,
 * o ML Engineer procura grupos de linhas parecidas.
 *
 * Com mais de uma versão pronta, a pessoa escolhe qual analisar; o padrão é a
 * atual (ADR-0020).
 */
import { Play } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState } from "react";

import { describeError } from "@/components/states/error-state";
import { Button } from "@/components/ui/button";
import { FormField } from "@/components/ui/form-field";
import { Select } from "@/components/ui/select";
import { Spinner } from "@/components/ui/spinner";
import { Textarea } from "@/components/ui/textarea";
import {
  useDatasetVersion,
  type ColumnProfile,
  type DatasetVersion,
} from "@/features/datasets/api";
import { useCapabilities } from "@/features/system/capabilities";
import { cn } from "@/lib/cn";

import { useStartAnalysis, type AnalysisType } from "./api";
import { TYPE_DESCRIPTION, TYPE_LABEL } from "./labels";
import { useI18n } from "@/i18n";

export const QUESTION_MAX_LENGTH = 1000;
export const ANALYSIS_TYPES: readonly AnalysisType[] = [
  "exploratory",
  "data_quality",
  "statistical",
  "anomaly_detection",
  "machine_learning",
];
// Os mesmos tipos de coluna que o backend aceita como alvo.
export const TARGET_KINDS: readonly ColumnProfile["kind"][] = ["numeric", "categorical", "boolean"];

export function StartAnalysis({
  datasetId,
  columns,
  versions = [],
}: {
  datasetId: string;
  /** Colunas da versão atual. */
  columns: ColumnProfile[];
  /** Versões prontas, da mais nova (a atual) para a mais antiga. */
  versions?: readonly DatasetVersion[];
}) {
  const { t } = useI18n();
  const router = useRouter();
  const capabilities = useCapabilities();
  const start = useStartAnalysis(datasetId);
  const [type, setType] = useState<AnalysisType>("exploratory");
  const [question, setQuestion] = useState("");
  const [target, setTarget] = useState("");
  const [versionNumber, setVersionNumber] = useState<number | null>(null);

  // Uma versão antiga pode ter outras colunas: o alvo vem do perfil dela.
  const current = versions[0];
  const chosen = versions.find((v) => v.version_number === versionNumber);
  const older = chosen && chosen.id !== current?.id ? chosen : undefined;
  const olderDetail = useDatasetVersion(datasetId, older?.version_number ?? null);
  const versionColumns = older ? (olderDetail.data?.profile?.columns ?? []) : columns;
  const targets = versionColumns.filter((column) => TARGET_KINDS.includes(column.kind));

  const llmConfigured = capabilities.data?.llm_configured ?? false;
  const tooLong = question.length > QUESTION_MAX_LENGTH;

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    try {
      const analysis = await start.mutateAsync({
        analysis_type: type,
        question: llmConfigured && question.trim() ? question.trim() : null,
        target_column: type === "machine_learning" && target ? target : null,
        dataset_version_id: older?.id ?? null,
      });
      router.push(`/analyses/${analysis.id}`);
    } catch {
      // O erro fica em start.error e aparece abaixo do botão.
    }
  }

  return (
    <form onSubmit={submit} className="grid gap-5 rounded-xl border border-border bg-surface p-5">
      <fieldset className="grid gap-2">
        <legend className="mb-2 font-medium text-fg">{t("What should DataMind look at?")}</legend>
        <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
          {ANALYSIS_TYPES.map((value) => (
            <label
              key={value}
              className={cn(
                "spotlight flex lift cursor-pointer items-start gap-3 rounded-md border px-4 py-3",
                type === value
                  ? "border-primary bg-primary-subtle"
                  : "border-border hover:border-border-strong",
              )}
            >
              <input
                type="radio"
                name="analysis-type"
                value={value}
                checked={type === value}
                onChange={() => setType(value)}
                className="mt-1 accent-primary"
              />
              <span className="grid gap-0.5">
                <span className="font-medium text-fg">{t(TYPE_LABEL[value])}</span>
                <span className="text-sm text-fg-muted">{t(TYPE_DESCRIPTION[value])}</span>
              </span>
            </label>
          ))}
        </div>
      </fieldset>

      {versions.length > 1 ? (
        <FormField label={t("Dataset version")} className="max-w-xs">
          {(control) => (
            <Select
              {...control}
              value={versionNumber ?? current?.version_number ?? ""}
              onChange={(event) => {
                setVersionNumber(Number(event.target.value));
                setTarget(""); // a coluna escolhida pode não existir na outra versão
              }}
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

      {type === "machine_learning" ? (
        <FormField
          label={t("Column to predict")}
          hint={t("Choose none to find groups of similar rows instead.")}
        >
          {(control) => (
            <Select {...control} value={target} onChange={(event) => setTarget(event.target.value)}>
              <option value="">{t("None: find groups")}</option>
              {targets.map((column) => (
                <option key={column.name} value={column.name}>
                  {column.name}
                </option>
              ))}
            </Select>
          )}
        </FormField>
      ) : null}

      {llmConfigured ? (
        <FormField
          label={t("Question (optional)")}
          hint={t(
            "The AI planner picks the steps that answer it. All numbers are still computed by Python.",
          )}
          error={
            tooLong
              ? t("Keep the question under {QUESTION_MAX_LENGTH} characters.", {
                  QUESTION_MAX_LENGTH,
                })
              : undefined
          }
        >
          {(control) => (
            <Textarea
              {...control}
              rows={3}
              value={question}
              onChange={(event) => setQuestion(event.target.value)}
              placeholder={t("Which region has the highest average price?")}
            />
          )}
        </FormField>
      ) : capabilities.isSuccess ? (
        <p className="text-sm text-fg-muted">
          {t(
            "No language model is configured, so the analysis follows a fixed plan and has no written interpretation.",
          )}
        </p>
      ) : null}

      <div className="flex flex-wrap items-center gap-3">
        <Button type="submit" disabled={start.isPending || tooLong}>
          {start.isPending ? <Spinner /> : <Play aria-hidden />}
          {t("Run analysis")}
        </Button>
        {start.isError ? (
          <p role="alert" className="text-sm text-danger">
            {describeError(start.error, t)}
          </p>
        ) : null}
      </div>
    </form>
  );
}
