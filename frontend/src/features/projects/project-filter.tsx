"use client";

/** Filtro "Projeto" das listas de modelos e relatórios ("" = todos os projetos). */
import { Select } from "@/components/ui/select";
import { useI18n } from "@/i18n";

import { useProjects } from "./api";

export function ProjectFilter({
  id,
  value,
  onChange,
}: {
  id: string;
  value: string;
  onChange: (projectId: string) => void;
}) {
  const { t } = useI18n();
  const projects = useProjects();
  return (
    <div className="grid max-w-xs gap-1.5">
      <label htmlFor={id} className="text-sm font-medium text-fg">
        {t("Project")}
      </label>
      <Select id={id} value={value} onChange={(event) => onChange(event.target.value)}>
        <option value="">{t("All projects")}</option>
        {projects.data?.map((item) => (
          <option key={item.id} value={item.id}>
            {item.name}
          </option>
        ))}
      </Select>
    </div>
  );
}
