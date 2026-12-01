/** Appearance (dark mode). The cookie lets the very first paint use the right colors; the User row keeps it per person. */
export const THEME_COOKIE = "ryze_theme";
export const THEMES = ["light", "dark", "system"] as const;
export type Theme = (typeof THEMES)[number];
export const asTheme = (v: unknown): Theme => (THEMES.includes(v as Theme) ? (v as Theme) : "light");
/** Class on <html>; tailwind.config.ts turns it into colors. */
export const themeClass = (t: Theme) => (t === "dark" ? "theme-dark" : t === "system" ? "theme-system" : "");
