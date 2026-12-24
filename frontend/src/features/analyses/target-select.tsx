"use client";

/**
 * "Coluna a prever" de uma análise de machine learning.
 *
 * Sem coluna escolhida (valor vazio), o engenheiro de ML procura grupos de
 * linhas parecidas em vez de treinar um modelo.
 */
import { FormField } from "@/components/ui/form-field";
import { Select } from "@/components/ui/select";
import type { ColumnProfile } from "@/features/datasets/api";
import { useI18n } from "@/i18n";

// Os mesmos tipos de coluna que o backend aceita como alvo.
export const TARGET_KINDS: readonly ColumnProfile["kind"][] = ["numeric", "categorical", "boolean"];

export function TargetSelect({
  columns,
  value,
  onChange,
}: {
  /** Todas as colunas; só as que podem ser previstas viram opção. */
  columns: readonly ColumnProfile[];
  value: string;
  onChange: (column: string) => void;
}) {
  const { t } = useI18n();
  const targets = columns.filter((column) => TARGET_KINDS.includes(column.kind));
  return (
    <FormField
      label={t("Column to predict")}
      hint={t("Choose none to find groups of similar rows instead.")}
    >
      {(control) => (
        <Select {...control} value={value} onChange={(event) => onChange(event.target.value)}>
          <option value="">{t("None: find groups")}</option>
          {targets.map((column) => (
            <option key={column.name} value={column.name}>
              {column.name}
            </option>
          ))}
        </Select>
      )}
    </FormField>
  );
}
