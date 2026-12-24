"use client";

import { FileUp, X } from "lucide-react";
import { useRef, useState } from "react";

import { describeError } from "@/components/states/error-state";
import { Button } from "@/components/ui/button";
import { toast } from "@/components/ui/toaster";
import { useCapabilities } from "@/features/system/capabilities";
import { cn } from "@/lib/cn";

import { UploadCancelledError, useUploadDataset } from "./api";
import { useI18n, type I18n } from "@/i18n";

/** Extensão do arquivo em minúsculas, ex.: "Vendas.CSV" -> "csv". */
export function fileExtension(name: string): string {
  const dot = name.lastIndexOf(".");
  return dot === -1 ? "" : name.slice(dot + 1).toLowerCase();
}

/**
 * Confere o arquivo antes de enviar, para dar a resposta na hora. É só uma
 * conveniência: o servidor faz as mesmas verificações (e outras) de novo.
 */
export function checkFile(
  file: File,
  formats: readonly string[],
  maxBytes: number,
  { t, fmt }: Pick<I18n, "t" | "fmt">,
): string | null {
  if (!formats.includes(fileExtension(file.name))) {
    return t("{name} is not a supported file. Use {formats}.", {
      name: file.name,
      formats: formats.map((f) => f.toUpperCase()).join(", "),
    });
  }
  if (file.size === 0) return t("{name} is empty.", { name: file.name });
  if (file.size > maxBytes) {
    return t("{name} is {size}; the limit is {limit}.", {
      name: file.name,
      size: fmt.formatBytes(file.size),
      limit: fmt.formatBytes(maxBytes),
    });
  }
  return null;
}

interface Upload {
  name: string;
  progress: number;
  controller: AbortController;
}

export function UploadDropzone({ projectId }: { projectId: string }) {
  const i18n = useI18n();
  const { t, fmt } = i18n;
  const capabilities = useCapabilities();
  const upload = useUploadDataset(projectId);
  const inputRef = useRef<HTMLInputElement>(null);
  const [dragging, setDragging] = useState(false);
  const [current, setCurrent] = useState<Upload | null>(null);
  const [problem, setProblem] = useState<string | null>(null);

  const formats = capabilities.data?.upload.formats ?? [];
  const maxBytes = capabilities.data?.upload.max_bytes ?? 0;
  const disabled = !capabilities.data || current !== null;

  async function start(file: File) {
    const error = checkFile(file, formats, maxBytes, i18n);
    setProblem(error);
    if (error) return;

    const controller = new AbortController();
    setCurrent({ name: file.name, progress: 0, controller });
    try {
      await upload.mutateAsync({
        file,
        signal: controller.signal,
        onProgress: (progress) => setCurrent((u) => (u ? { ...u, progress } : u)),
      });
      toast.success(t("{name} uploaded", { name: file.name }), {
        description: t("It is being processed; the profile appears when it is ready."),
      });
    } catch (err) {
      if (!(err instanceof UploadCancelledError)) setProblem(describeError(err, t));
    } finally {
      setCurrent(null);
    }
  }

  function onFiles(files: FileList | null) {
    const file = files?.[0];
    if (file && !disabled) void start(file);
  }

  if (current) {
    const percent = Math.round(current.progress * 100);
    return (
      <div className="grid gap-3 rounded-xl border border-border bg-surface px-5 py-4">
        <div className="flex items-center gap-3">
          <FileUp aria-hidden className="size-4 shrink-0 text-fg-muted" />
          <span className="min-w-0 flex-1 truncate font-medium text-fg">{current.name}</span>
          <span className="text-sm text-fg-muted tabular">
            {percent < 100 ? `${percent}%` : t("Finishing…")}
          </span>
          <Button
            variant="ghost"
            size="icon-sm"
            aria-label={t("Cancel upload of {name}", { name: current.name })}
            onClick={() => current.controller.abort()}
          >
            <X aria-hidden />
          </Button>
        </div>
        <div
          role="progressbar"
          aria-label={t("Uploading {name}", { name: current.name })}
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={percent}
          className="h-1.5 overflow-hidden rounded-full bg-surface-raised"
        >
          <div
            className="h-full bg-primary transition-[width] duration-150"
            style={{ width: `${percent}%` }}
          />
        </div>
      </div>
    );
  }

  return (
    <div className="grid gap-2">
      <div
        onDragOver={(event) => {
          event.preventDefault();
          if (!disabled) setDragging(true);
        }}
        onDragLeave={() => setDragging(false)}
        onDrop={(event) => {
          event.preventDefault();
          setDragging(false);
          onFiles(event.dataTransfer.files);
        }}
        className={cn(
          "group spotlight flex flex-col items-start gap-3 rounded-xl border border-dashed border-border-strong px-5 py-6 transition-colors duration-300 hover:border-primary/60 sm:flex-row sm:items-center",
          dragging && "border-primary bg-primary-subtle",
        )}
      >
        <FileUp
          aria-hidden
          className={cn(
            "size-5 shrink-0 text-fg-muted transition-transform duration-500 ease-[var(--ease-spring)] group-hover:-translate-y-1 group-hover:text-primary",
            dragging && "-translate-y-1 text-primary",
          )}
        />
        <div className="grid flex-1 gap-0.5">
          <p className="font-medium text-fg">{t("Drop a file here to add a dataset")}</p>
          <p className="text-sm text-fg-muted">
            {capabilities.data
              ? t("{formats} up to {size}", {
                  formats: formats.map((f) => f.toUpperCase()).join(", "),
                  size: fmt.formatBytes(maxBytes),
                })
              : t("Checking upload limits…")}
          </p>
        </div>
        <Button variant="secondary" disabled={disabled} onClick={() => inputRef.current?.click()}>
          {t("Choose file")}
        </Button>
        <input
          ref={inputRef}
          type="file"
          className="sr-only"
          tabIndex={-1}
          aria-label={t("Dataset file")}
          accept={formats.map((f) => `.${f}`).join(",")}
          onChange={(event) => {
            onFiles(event.target.files);
            event.target.value = ""; // permite escolher o mesmo arquivo de novo
          }}
        />
      </div>
      {problem ? (
        <p role="alert" className="text-sm text-danger">
          {problem}
        </p>
      ) : null}
    </div>
  );
}
