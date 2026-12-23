"use client";

import { LogOut, Settings } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";

import { toast } from "@/components/ui/toaster";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { describeError } from "@/components/states/error-state";
import { useLogout, type User } from "@/features/auth/api";
import { useI18n } from "@/i18n";

export function initials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  const first = parts[0]?.[0] ?? "";
  const last = parts.length > 1 ? (parts.at(-1)?.[0] ?? "") : "";
  return (first + last).toLocaleUpperCase() || "?";
}

export function AccountMenu({ user }: { user: User }) {
  const { t } = useI18n();
  const router = useRouter();
  const logout = useLogout();

  async function signOut() {
    try {
      await logout.mutateAsync();
      router.replace("/login");
    } catch (error) {
      toast.error(t("Sign out failed"), { description: describeError(error, t) });
    }
  }

  return (
    <DropdownMenu>
      <DropdownMenuTrigger className="ml-1 flex size-8 items-center justify-center rounded-full border border-border-strong bg-surface-raised text-sm font-medium text-fg transition-colors hover:border-fg-faint">
        {/* As iniciais são só visuais; o leitor de tela ouve o texto escondido.
            Assim o nome acessível e o texto visível não se contradizem. */}
        <span aria-hidden>{initials(user.name)}</span>
        <span className="sr-only">
          {t("Account menu for")} {user.name}
        </span>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-60">
        <DropdownMenuLabel className="grid gap-0.5">
          <span className="truncate font-medium text-fg">{user.name}</span>
          <span className="truncate">{user.email}</span>
        </DropdownMenuLabel>
        <DropdownMenuSeparator />
        <DropdownMenuItem asChild>
          <Link href="/settings">
            <Settings aria-hidden />
            {t("Settings")}
          </Link>
        </DropdownMenuItem>
        <DropdownMenuItem onSelect={signOut} disabled={logout.isPending}>
          <LogOut aria-hidden />
          {t("Sign out")}
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
