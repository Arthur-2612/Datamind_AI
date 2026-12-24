"use client";

/**
 * Caixa de mensagem do workspace: o dataset, o tipo de análise e o texto.
 *
 * Enviar a mensagem inicia uma análise. Com um modelo de linguagem configurado,
 * o texto vira a pergunta que o planejador lê; sem ele, a análise segue o
 * plano fixo do tipo e o texto fica só como registro na conversa.
 */
import { Send } from "lucide-react";
import { useState } from "react";

import { describeError } from "@/components/states/error-state";
import { Button } from "@/components/ui/button";
import { FormField } from "@/components/ui/form-field";
import { Select } from "@/components/ui/select";
import { Spinner } from "@/components/ui/spinner";
import { Textarea } from "@/components/ui/textarea";
import type { AnalysisType } from "@/features/analyses/api";
import { TYPE_LABEL } from "@/features/analyses/labels";
import { ANALYSIS_TYPES, TARGET_KINDS } from "@/features/analyses/start-analysis";
import { useDataset, type Dataset } from "@/features/datasets/api";
import { useCapabilities } from "@/features/system/capabilities";

import { MESSAGE_MAX_LENGTH, type MessageInput } from "./api";
import { useI18n } from "@/i18n";

export function Composer({
  datasets,
  datasetId,
  onDatasetChange,
  onSend,
  sending,
  error,
}: {
  datasets: Dataset[];
  datasetId: string;
  onDatasetChange: (id: string) => void;
  onSend: (body: MessageInput) => Promise<boolean>;
  sending: boolean;
  error: unknown;
}) {
  const { t } = useI18n();
  const capabilities = useCapabilities();
  const dataset = useDataset(datasetId);
  const [type, setType] = useState<AnalysisType>("exploratory");
  const [target, setTarget] = useState("");
  const [content, setContent] = useState("");

  const llmConfigured = capabilities.data?.llm_configured ?? false;
  const columns = dataset.data?.profile?.columns ?? [];
  const targets = columns.filter((column) => TARGET_KINDS.includes(column.kind));
  const tooLong = content.length > MESSAGE_MAX_LENGTH;
  const blank = content.trim() === "";

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    if (blank || tooLong) return;
    const sent = await onSend({
      content: content.trim(),
      dataset_id: datasetId,
      analysis_type: type,
      target_column: type === "machine_learning" && target ? target : null,
    });
    if (sent) setContent("");
  }

  function onKeyDown(event: React.KeyboardEvent<HTMLTextAreaElement>) {
    // Ctrl+Enter (ou Cmd+Enter no Mac) envia sem tirar a mão do teclado.
    if (event.key === t("Enter") && (event.ctrlKey || event.metaKey)) {
      event.preventDefault();
      event.currentTarget.form?.requestSubmit();
    }
  }

  return (
    <form
      onSubmit={submit}
      aria-label={t("New message")}
      className="grid gap-4 rounded-xl border border-border-strong bg-surface p-4 transition-[border-color,box-shadow] duration-300 focus-within:border-primary/60 focus-within:shadow-[0_0_0_4px_var(--primary-subtle),0_20px_50px_-24px_var(--primary)]"
    >
      <div className="grid gap-3 sm:grid-cols-2">
        <FormField label={t("Dataset")}>
          {(control) => (
            <Select
              {...control}
              value={datasetId}
              onChange={(event) => {
                onDatasetChange(event.target.value);
                setTarget("");
              }}
            >
              {datasets.map((item) => (
                <option key={item.id} value={item.id}>
                  {item.original_filename}
                </option>
              ))}
            </Select>
          )}
        </FormField>
        <FormField label={t("Analysis")}>
          {(control) => (
            <Select
              {...control}
              value={type}
              onChange={(event) => setType(event.target.value as AnalysisType)}
            >
              {ANALYSIS_TYPES.map((value) => (
                <option key={value} value={value}>
                  {t(TYPE_LABEL[value])}
                </option>
              ))}
            </Select>
          )}
        </FormField>
      </div>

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

      <FormField
        label={t("Message")}
        hint={
          llmConfigured
            ? t(
                "The AI planner picks the steps that answer it. All numbers are computed by Python.",
              )
            : capabilities.isSuccess
              ? t(
                  "No language model is configured: the analysis follows the fixed plan for its type and your message is kept as a note.",
                )
              : undefined
        }
        error={
          tooLong
            ? t("Keep the message under {MESSAGE_MAX_LENGTH} characters.", { MESSAGE_MAX_LENGTH })
            : undefined
        }
      >
        {(control) => (
          <Textarea
            {...control}
            rows={3}
            value={content}
            onChange={(event) => setContent(event.target.value)}
            onKeyDown={onKeyDown}
            placeholder={t("Which region has the highest average price?")}
          />
        )}
      </FormField>

      <div className="flex flex-wrap items-center gap-3">
        <Button type="submit" disabled={sending || blank || tooLong}>
          {sending ? <Spinner /> : <Send aria-hidden />}
          {t("Run analysis")}
        </Button>
        <span className="text-sm text-fg-muted">{t("Ctrl + Enter also sends.")}</span>
        {error ? (
          <p role="alert" className="basis-full text-sm text-danger">
            {describeError(error, t)}
          </p>
        ) : null}
      </div>
    </form>
  );
}
