"use client";

import { useCallback, useSyncExternalStore } from "react";

import { applyTheme, readTheme, type Theme } from "@/lib/theme";

function subscribe(onChange: () => void) {
  window.addEventListener("dm-theme-change", onChange);
  window.addEventListener("storage", onChange);
  return () => {
    window.removeEventListener("dm-theme-change", onChange);
    window.removeEventListener("storage", onChange);
  };
}

export function useTheme(): { theme: Theme; setTheme: (theme: Theme) => void } {
  const theme = useSyncExternalStore(subscribe, readTheme, () => "dark" as const);
  const setTheme = useCallback((next: Theme) => applyTheme(next), []);
  return { theme, setTheme };
}
