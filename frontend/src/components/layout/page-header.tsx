import { cn } from "@/lib/cn";

interface PageHeaderProps {
  title: string;
  description?: React.ReactNode;
  actions?: React.ReactNode;
  className?: string;
}

export function PageHeader({ title, description, actions, className }: PageHeaderProps) {
  return (
    <div
      className={cn(
        "flex flex-col gap-5 pb-2 lg:flex-row lg:items-end lg:justify-between",
        className,
      )}
    >
      <div className="grid min-w-0 gap-2">
        <h1 className="type-display text-2xl text-balance break-words text-fg md:text-3xl">
          {title}
        </h1>
        {description ? <p className="max-w-prose text-md text-fg-muted">{description}</p> : null}
      </div>
      {actions ? <div className="flex shrink-0 flex-wrap items-center gap-2">{actions}</div> : null}
    </div>
  );
}
