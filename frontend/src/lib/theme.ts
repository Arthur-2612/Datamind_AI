export type Theme = "dark" | "light";

export const THEME_STORAGE_KEY = "dm-theme";

/**
 * Runs before first paint (inlined in <head>) so the stored theme is applied
 * without a flash. Kept dependency-free and tiny on purpose.
 */
export const THEME_BOOT_SCRIPT = `try{var t=localStorage.getItem("${THEME_STORAGE_KEY}");if(t==="light"||t==="dark")document.documentElement.dataset.theme=t}catch(e){}`;

export function readTheme(): Theme {
  if (typeof document === "undefined") return "dark";
  return document.documentElement.dataset["theme"] === "light" ? "light" : "dark";
}

export function applyTheme(theme: Theme): void {
  document.documentElement.dataset["theme"] = theme;
  try {
    localStorage.setItem(THEME_STORAGE_KEY, theme);
  } catch {
    // Storage can be unavailable (private mode); the theme still applies for this page.
  }
  window.dispatchEvent(new Event("dm-theme-change"));
}
