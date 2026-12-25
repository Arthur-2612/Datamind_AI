import { fieldBase } from "@/components/ui/input";
import { cn } from "@/lib/cn";

export function Textarea({ className, rows = 4, ...props }: React.ComponentProps<"textarea">) {
  return <textarea rows={rows} className={cn(fieldBase, "py-2.5", className)} {...props} />;
}
