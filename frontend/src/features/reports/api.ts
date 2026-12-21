"use client";

/**
 * Relatórios (ADR-0018): o relatório é a própria análise concluída, então o
 * id do relatório é o id da análise. Aqui ficam a lista e os downloads.
 */
import { keepPreviousData, useMutation, useQuery } from "@tanstack/react-query";

import { api, unwrap } from "@/services/api-client";
import type { paths } from "@/types/api";

export type ReportFilters = NonNullable<paths["/api/v1/reports"]["get"]["parameters"]["query"]>;

export function useReports(filters: ReportFilters) {
  return useQuery({
    queryKey: ["reports", "list", filters],
    queryFn: async () => unwrap(await api.GET("/api/v1/reports", { params: { query: filters } })),
    placeholderData: keepPreviousData,
  });
}

/** O que baixar: o PDF inteiro ou uma tabela de um passo em CSV. */
export type ReportFile =
  | { analysisId: string; format: "pdf" }
  | { analysisId: string; format: "csv"; task: string; table: number };

/** Nome que o servidor mandou em ``Content-Disposition`` (ou um padrão). */
export function fileNameFrom(header: string | null, fallback: string): string {
  const match = header?.match(/filename="([^"]+)"/);
  return match?.[1] ?? fallback;
}

/** Entrega o arquivo ao navegador como um download comum. */
function saveBlob(blob: Blob, name: string) {
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = name;
  document.body.append(link);
  link.click();
  link.remove();
  // O navegador já começou o download; o endereço temporário pode ser liberado.
  setTimeout(() => URL.revokeObjectURL(url), 0);
}

/**
 * Baixa pelo mesmo cliente da API (em vez de um link simples) para que uma
 * sessão expirada seja renovada sozinha e um erro apareça na tela, não como
 * uma página de JSON.
 */
export function useDownloadReport() {
  return useMutation({
    mutationFn: async (file: ReportFile) => {
      const { analysisId, ...query } = file;
      const result = await api.GET("/api/v1/reports/{analysis_id}/download", {
        params: { path: { analysis_id: analysisId }, query },
        parseAs: "blob",
      });
      const blob = unwrap(result) as unknown as Blob;
      const name = fileNameFrom(
        result.response.headers.get("content-disposition"),
        `report.${file.format}`,
      );
      saveBlob(blob, name);
      return name;
    },
  });
}
