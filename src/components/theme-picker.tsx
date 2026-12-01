"use client";
import { useEffect, useState, useTransition } from "react";
import { saveTheme } from "@/lib/theme-actions";
import { THEME_COOKIE, asTheme, themeClass, type Theme } from "@/lib/theme";

const OPTIONS: { value: Theme; label: string; icon: string }[] = [
  { value: "light", label: "Light", icon: "☀️" },
  { value: "dark", label: "Dark", icon: "🌙" },
  { value: "system", label: "Match device", icon: "📱" },
];

/** Put the colors on the page right away (no reload) and remember them in this browser. */
export function applyTheme(t: Theme) {
  const html = document.documentElement;
  html.classList.remove("theme-dark", "theme-system");
  const c = themeClass(t);
  if (c) html.classList.add(c);
  document.cookie = `${THEME_COOKIE}=${t}; path=/; max-age=${60 * 60 * 24 * 400}; samesite=lax${location.protocol === "https:" ? "; secure" : ""}`;
}

const cookieTheme = () => asTheme(document.cookie.match(new RegExp(`(?:^|; )${THEME_COOKIE}=([^;]*)`))?.[1]);

/** Keeps this device in step with the person's saved choice (e.g. they picked Dark on their iPad, now on their phone). */
export function ThemeSync({ theme }: { theme: Theme }) {
  useEffect(() => { if (cookieTheme() !== theme) applyTheme(theme); }, [theme]);
  return null;
}

/** Light / Dark / Match device, as one row of three buttons. */
export function ThemePicker({ theme, compact = false }: { theme: Theme; compact?: boolean }) {
  const [value, setValue] = useState(theme);
  const [, start] = useTransition();
  useEffect(() => setValue(theme), [theme]);
  const pick = (t: Theme) => { setValue(t); applyTheme(t); start(() => saveTheme(t)); };
  return (
    <div role="radiogroup" aria-label="Appearance" className="grid grid-cols-3 gap-1 rounded-xl bg-slate-100 p-1">
      {OPTIONS.map((o) => (
        <button key={o.value} type="button" role="radio" aria-checked={value === o.value} onClick={() => pick(o.value)}
          className={`flex items-center justify-center gap-1.5 rounded-lg px-2 ${compact ? "py-1.5 text-xs" : "py-2 text-sm"} font-medium text-slate-600 aria-checked:bg-white aria-checked:text-slate-900 aria-checked:shadow-sm`}>
          <span aria-hidden>{o.icon}</span><span>{o.label}</span>
        </button>
      ))}
    </div>
  );
}
