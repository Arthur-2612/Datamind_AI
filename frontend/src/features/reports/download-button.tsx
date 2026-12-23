"use client";

import { Download, FileText } from "lucide-react";

import { describeError } from "@/components/states/error-state";
import { Button } from "@/components/ui/button";
import { Spinner } from "@/components/ui/spinner";
import { toast } from "@/components/ui/toaster";

import { useDownloadReport, type ReportFile } from "./api";
import { useI18n } from "@/i18n";

/**
 * Botão de download do relatório (PDF) ou de uma tabela (CSV).
 *
 * Enquanto o servidor monta o arquivo, o botão fica desabilitado com um
 * indicador; se der errado, um aviso explica o motivo.
 */
export function DownloadButton({
  file,
  label,
  accessibleLabel,
  size = "sm",
  variant = "secondary",
}: {
  file: ReportFile;
  label: string;
  accessibleLabel?: string;
  size?: "sm" | "md";
  variant?: "primary" | "secondary" | "ghost";
}) {
  const { t } = useI18n();
  const download = useDownloadReport();
  const Icon = file.format === "pdf" ? FileText : Download;

  return (
    <Button
      size={size}
      variant={variant}
      aria-label={accessibleLabel}
      disabled={download.isPending}
      onClick={() =>
        download.mutate(file, {
          onError: (error) =>
            toast.error(t("The download did not start"), { description: describeError(error, t) }),
        })
      }
    >
      {download.isPending ? <Spinner /> : <Icon aria-hidden />}
      {download.isPending ? t("Preparing…") : label}
    </Button>
  );
}
