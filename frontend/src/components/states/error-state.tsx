"use client";

import { CircleAlert, RotateCw } from "lucide-react";

import { Button } from "@/components/ui/button";
import { cn } from "@/lib/cn";
import { ApiError } from "@/services/api-client";
import { useI18n, type I18n } from "@/i18n";

interface ErrorStateProps {
  title?: string;
  error?: unknown;
  /** Shows a retry button when provided. */
  onRetry?: () => void;
  retrying?: boolean;
  className?: string;
}

/**
 * O texto de um erro para a pessoa. Mensagens da API já chegam no idioma
 * escolhido (o backend lê o cookie de idioma); as outras traduzimos aqui.
 */
export function describeError(error: unknown, t: I18n["t"]): string {
  if (error instanceof ApiError) return error.message;
  if (error instanceof TypeError)
    return t("The server could not be reached. Check your connection.");
  return t("Something unexpected happened.");
}

export function ErrorState({
  title,
  error,
  onRetry,
  retrying = false,
  className,
}: ErrorStateProps) {
  const { t } = useI18n();
  const requestId = error instanceof ApiError ? error.requestId : null;
  return (
    <div
      role="alert"
      className={cn(
        "flex flex-col items-start gap-3 rounded-xl bg-surface px-5 py-4 shadow-[inset_6px_0_0_0_var(--danger)]",
        className,
      )}
    >
      <div className="flex items-start gap-3">
        <CircleAlert aria-hidden className="mt-0.5 size-4 shrink-0 text-danger" />
        <div className="grid gap-1">
          <p className="font-medium text-fg">{title ?? t("This could not be loaded")}</p>
          <p className="text-base text-fg-muted">{describeError(error, t)}</p>
          {requestId ? (
            <p className="text-sm text-fg-muted">
              {t("Request ID")} <span className="font-mono select-all">{requestId}</span>
            </p>
          ) : null}
        </div>
      </div>
      {onRetry ? (
        <Button variant="secondary" size="sm" onClick={onRetry} loading={retrying} className="ml-7">
          {retrying ? null : <RotateCw aria-hidden />}
          {t("Try again")}
        </Button>
      ) : null}
    </div>
  );
}
