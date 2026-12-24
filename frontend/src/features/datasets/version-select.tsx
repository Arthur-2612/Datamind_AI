"use client";

/**
 * Seletor de versão do dataset: "Versão 3 (atual)", "Versão 2"...
 *
 * Usado ao iniciar uma análise e ao escolher a versão de partida de uma
 * limpeza. A primeira versão da lista é a atual.
 */
import { FormField } from "@/components/ui/form-field";
import { Select } from "@/components/ui/select";
import { useI18n } from "@/i18n";

import type { DatasetVersion } from "./api";

export function VersionSelect({
  label,
  versions,
  value,
  onChange,
}: {
  label: string;
  /** Versões prontas, da mais nova (a atual) para a mais antiga. */
  versions: readonly DatasetVersion[];
  value: number | "";
  onChange: (versionNumber: number) => void;
}) {
  const { t } = useI18n();
  return (
    <FormField label={label} className="max-w-xs">
      {(control) => (
        <Select
          {...control}
          value={value}
          onChange={(event) => onChange(Number(event.target.value))}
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
  );
}
