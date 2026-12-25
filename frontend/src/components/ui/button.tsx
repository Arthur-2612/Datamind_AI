import { Slot } from "@radix-ui/react-slot";
import { cva, type VariantProps } from "class-variance-authority";

import { Spinner } from "@/components/ui/spinner";
import { cn } from "@/lib/cn";

export const buttonVariants = cva(
  "inline-flex shrink-0 items-center justify-center gap-2 font-semibold whitespace-nowrap transition-[color,background-color,border-color,transform] duration-200 ease-standard select-none active:scale-[0.97] active:duration-100 disabled:pointer-events-none disabled:opacity-50 aria-disabled:pointer-events-none aria-disabled:opacity-50 [&_svg]:size-4 [&_svg]:shrink-0",
  {
    variants: {
      variant: {
        // Ao passar o ponteiro, o lado reto solta quadradinhos, como o "D" do logo.
        primary: "sheds-cells rounded-d bg-primary text-primary-fg hover:bg-primary-hover",
        secondary:
          "rounded-d border-2 border-border bg-surface text-fg hover:border-border-strong hover:bg-surface-hover",
        ghost: "rounded-d text-fg-muted hover:bg-surface-hover hover:text-fg",
        danger: "rounded-d bg-danger text-danger-fg hover:bg-danger-hover",
        link: "link-grow h-auto rounded-none px-0 text-primary active:scale-100",
      },
      // --d é meia altura: o lado direito vira um semicírculo (rounded-d, globals.css).
      size: {
        sm: "h-9 pr-4 pl-3 text-sm [--d:18px]",
        md: "h-11 pr-6 pl-4 text-base [--d:22px]",
        lg: "h-13 pr-7 pl-5 text-md [--d:26px]",
        icon: "size-10 [--d:20px]",
        "icon-sm": "size-9 [--d:18px]",
      },
    },
    defaultVariants: { variant: "primary", size: "md" },
  },
);

export interface ButtonProps
  extends React.ComponentProps<"button">, VariantProps<typeof buttonVariants> {
  asChild?: boolean;
  /** Shows a spinner, disables the button and announces the busy state. */
  loading?: boolean;
}

export function Button({
  className,
  variant,
  size,
  asChild = false,
  loading = false,
  disabled,
  children,
  type,
  ...props
}: ButtonProps) {
  if (asChild) {
    return (
      <Slot className={cn(buttonVariants({ variant, size }), className)} {...props}>
        {children}
      </Slot>
    );
  }
  return (
    <button
      type={type ?? "button"}
      className={cn(buttonVariants({ variant, size }), className)}
      disabled={disabled || loading}
      aria-busy={loading || undefined}
      {...props}
    >
      {loading ? <Spinner /> : null}
      {children}
    </button>
  );
}
