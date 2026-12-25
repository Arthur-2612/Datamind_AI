import { cn } from "@/lib/cn";

export interface BarItem {
  label: string;
  value: number;
  /** O número já escrito no idioma da pessoa. */
  text: string;
  highlighted?: boolean;
}

/** Barras feitas de quadradinhos, com o número sempre escrito ao lado do nome. */
export function CellBars({
  label,
  items,
  max = Math.max(...items.map((item) => item.value)),
}: {
  label: string;
  items: readonly BarItem[];
  max?: number;
}) {
  return (
    <ul aria-label={label} className="grid gap-3">
      {items.map(({ label: name, value, text, highlighted }) => (
        <li key={name} className="grid gap-1.5">
          <span className="flex items-baseline justify-between gap-4">
            <span className={cn("min-w-0 truncate text-fg", highlighted && "font-semibold")}>
              {name}
            </span>
            <span className="type-display text-sm text-fg tabular">{text}</span>
          </span>
          <span
            aria-hidden
            className={cn("h-[11.5px] cell-row", highlighted ? "bg-primary" : "bg-fg-muted")}
            style={{ width: `${max > 0 ? Math.max(1, (Math.max(0, value) / max) * 100) : 0}%` }}
          />
        </li>
      ))}
    </ul>
  );
}
