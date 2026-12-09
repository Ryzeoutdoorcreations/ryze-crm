import type { Config } from "tailwindcss";
import plugin from "tailwindcss/plugin";
import twColors from "tailwindcss/colors";

/**
 * Dark mode (David, 2026-12-01). Every color the app uses is a CSS variable, so the usual classes (bg-white,
 * text-slate-900, bg-violet-50, ...) flip on their own when <html> has class "theme-dark" (or "theme-system" and the
 * device is in dark mode). No `dark:` classes needed; write plain Tailwind.
 *  - bg-white is the card/surface color; bg-slate-50 is the page and recessed areas.
 *  - Dark things (bg-slate-600..950, bg-black, colored bg 500+) keep their light-mode look, and so does everything
 *    inside them, so white text on a violet button or the dark top bar stays right.
 *  - Customer-facing pages and documents (proposals, contracts, invoices, POs) wrap in "theme-light" and never flip.
 */
const PALETTES = ["slate", "violet", "red", "green", "amber", "teal", "sky", "rose", "indigo", "blue", "emerald"] as const;
const SHADES = ["50", "100", "200", "300", "400", "500", "600", "700", "800", "900", "950"] as const;
type Shade = (typeof SHADES)[number];

const rgb = (hex: string) => {
  const n = parseInt(hex.slice(1), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
};
const ch = (c: number[]) => c.join(" ");
const mix = (a: number[], b: number[], t: number) => a.map((v, i) => Math.round(v * t + b[i] * (1 - t)));

// Dark surfaces
const PAGE = [11, 17, 31];
const SURFACE = [22, 31, 48];
const DARK_SLATE: Record<Shade, number[]> = {
  "50": [15, 22, 38], // page / recessed rows
  "100": [33, 44, 64], // chips, hover
  "200": [45, 57, 80], // borders
  "300": [64, 77, 101], // input borders
  "400": [116, 130, 153],
  "500": [148, 163, 184],
  "600": [172, 184, 202],
  "700": [203, 213, 225],
  "800": [226, 232, 240],
  "900": [241, 245, 249],
  "950": [248, 250, 252],
};

const palette = (name: (typeof PALETTES)[number]) => (twColors as unknown as Record<string, Record<Shade, string>>)[name];

function lightVars() {
  const v: Record<string, string> = { "--surface": "255 255 255", "--page": "248 250 252", "--border-default": "229 231 235" };
  for (const p of PALETTES) for (const s of SHADES) v[`--${p}-${s}`] = ch(rgb(palette(p)[s]));
  return v;
}

function darkVars() {
  const v: Record<string, string> = { "--surface": ch(SURFACE), "--page": ch(PAGE), "--border-default": ch(DARK_SLATE["200"]) };
  for (const s of SHADES) v[`--slate-${s}`] = ch(DARK_SLATE[s]);
  for (const p of PALETTES) {
    if (p === "slate") continue;
    const c = (s: Shade) => rgb(palette(p)[s]);
    const tint = (t: number) => ch(mix(c("500"), SURFACE, t));
    Object.assign(v, {
      [`--${p}-50`]: tint(0.12), [`--${p}-100`]: tint(0.2), [`--${p}-200`]: tint(0.34), [`--${p}-300`]: tint(0.55),
      [`--${p}-400`]: ch(c("400")), [`--${p}-500`]: ch(c("400")), [`--${p}-600`]: ch(c("400")),
      [`--${p}-700`]: ch(c("300")), [`--${p}-800`]: ch(c("200")), [`--${p}-900`]: ch(c("100")), [`--${p}-950`]: ch(c("50")),
    });
  }
  return { ...v, colorScheme: "dark" };
}

/** Elements that are dark in light mode: they and their contents keep light-mode colors in dark mode. */
const islandSelectors = [
  ...["600", "700", "800", "900", "950"].map((s) => `[class*="bg-slate-${s}"]`),
  '[class*="bg-black"]',
  ...PALETTES.filter((p) => p !== "slate").flatMap((p) => ["500", "600", "700", "800", "900"].map((s) => `[class*="bg-${p}-${s}"]`)),
  // Dark gradient cards (e.g. bg-gradient-to-br from-violet-800 to-slate-900 with white text) stay dark too.
  ...["600", "700", "800", "900", "950"].map((s) => `[class*="from-slate-${s}"]`),
  ...PALETTES.filter((p) => p !== "slate").flatMap((p) => ["500", "600", "700", "800", "900"].map((s) => `[class*="from-${p}-${s}"]`)),
];

const DARK = [".theme-dark", "@media (prefers-color-scheme: dark)"] as const;

const themes = plugin(({ addBase }) => {
  const light = lightVars();
  const dark = darkVars();
  // color: body's text-slate-800 is worked out on <body> (pale in dark mode) and inherited as a fixed colour,
  // so customer pages must set their own default text colour or unstyled text comes out near-invisible.
  const keepLight = { ...light, colorScheme: "light", color: "rgb(var(--slate-800))" };
  const islands = islandSelectors.map((s) => `.theme-dark ${s}`).join(",\n");
  const islandsSys = islandSelectors.map((s) => `.theme-system ${s}`).join(",\n");
  const inputs = {
    "input:not([type=checkbox]):not([type=radio]):not([type=range]):not([type=color]):not([type=file]), select, textarea": {
      backgroundColor: "rgb(var(--surface))",
      color: "rgb(var(--slate-900))",
    },
  };
  addBase({
    ":root": light,
    ".theme-dark": dark,
    // Light-mode looks wherever it's a dark island or a customer document.
    [islands]: light,
    ".theme-dark .theme-light, .theme-system .theme-light": keepLight,
    ...Object.fromEntries(Object.entries(inputs).map(([k, val]) => [k.split(", ").map((x) => `.theme-dark ${x}`).join(", "), val])),
    [DARK[1]]: {
      ".theme-system": dark,
      [islandsSys]: light,
      ...Object.fromEntries(Object.entries(inputs).map(([k, val]) => [k.split(", ").map((x) => `.theme-system ${x}`).join(", "), val])),
    },
  });
});

const varColor = (name: string) => `rgb(var(--${name}) / <alpha-value>)`;
const colors: Record<string, Record<string, string>> = {};
for (const p of PALETTES) colors[p] = Object.fromEntries(SHADES.map((s) => [s, varColor(`${p}-${s}`)]));

export default {
  content: [
    "./src/pages/**/*.{js,ts,jsx,tsx,mdx}",
    "./src/components/**/*.{js,ts,jsx,tsx,mdx}",
    "./src/app/**/*.{js,ts,jsx,tsx,mdx}",
  ],
  theme: {
    extend: {
      colors: {
        background: "var(--background)",
        foreground: "var(--foreground)",
        ...colors,
      },
      // bg-white is "the card color": white in light mode, dark slate in dark mode (text-white stays white).
      backgroundColor: { white: varColor("surface"), page: varColor("page") },
      borderColor: { DEFAULT: varColor("border-default") },
      divideColor: { DEFAULT: varColor("border-default") },
    },
  },
  plugins: [themes],
} satisfies Config;
