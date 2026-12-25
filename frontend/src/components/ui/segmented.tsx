"use client";

import { cn } from "@/lib/cn";

interface Option<Value> {
  value: Value;
  label: React.ReactNode;
  /** Idioma do rótulo, quando não é o da página (EN e PT). */
  lang?: string;
}

/** Botões lado a lado em que um está sempre escolhido (idioma, ligado/desligado). */
export function Segmented<Value extends string>({
  label,
  options,
  value,
  onChange,
  className,
}: {
  label: string;
  options: readonly Option<Value>[];
  value: Value;
  onChange: (value: Value) => void;
  className?: string | undefined;
}) {
  return (
    <div
      role="group"
      aria-label={label}
      className={cn(
        "inline-flex h-10 items-center rounded-d bg-surface p-1 text-sm text-fg [--d:20px]",
        className,
      )}
    >
      {options.map((option) => {
        const active = option.value === value;
        return (
          <button
            key={option.value}
            type="button"
            lang={option.lang}
            aria-pressed={active}
            onClick={() => onChange(option.value)}
            className={cn(
              "h-full rounded-d pr-3 pl-2.5 font-medium transition-colors duration-150 [--d:16px]",
              active ? "bg-fg text-bg" : "text-fg-muted hover:text-fg",
            )}
          >
            {option.label}
          </button>
        );
      })}
    </div>
  );
}
