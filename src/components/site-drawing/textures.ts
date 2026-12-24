/**
 * Pattern fills for site drawings, so a turf area looks like turf and pavers look like pavers (ArcSite-style swatches).
 * A shape uses its first price book item's drawing swatch (Settings > Price book > Drawing swatch); otherwise a built-in
 * pattern for its type. Runs in the browser: built-in patterns are drawn once on a small canvas and kept as a data URL.
 */
import { isPuttName, layerCategory, PAVER_COLORS, SURFACE_COLORS, surfaceRank, type DrawFill, type ProductDraw, type Shape } from "@/lib/site-drawing";

/** A repeating fill: one copy of `url` covers `ft` feet across (and `h` feet down when the picture isn't square). */
export type Fill = { key: string; url: string; ft: number; h?: number };
export type SwatchProduct = { id: string; name?: string; unit?: string; section?: string | null; swatch?: boolean; swatchFt?: number | null; v?: number; draw?: ProductDraw | null };

const cache = new Map<string, string>();
/** Same numbers every time, so a pattern never shimmers between redraws. */
function rng(seed: number) { return () => ((seed = (seed * 16807) % 2147483647) / 2147483647); }

type Painter = { ft: number; paint: (c: CanvasRenderingContext2D, s: number, r: () => number) => void };
const PAINTERS: Record<string, Painter> = {
  turf: { ft: 6, paint: (c, s, r) => {
    c.fillStyle = "#3f7a24"; c.fillRect(0, 0, s, s);
    // soft light and dark patches, then blades
    for (let i = 0; i < 14; i++) {
      const x = r() * s, y = r() * s, rad = 20 + r() * 40, tone = r() < 0.5 ? "120,170,70" : "30,70,20";
      // drawn again one tile over on each side so the patches wrap and the pattern has no seams
      for (const dx of [-s, 0, s]) for (const dy of [-s, 0, s]) {
        const g = c.createRadialGradient(x + dx, y + dy, 0, x + dx, y + dy, rad);
        g.addColorStop(0, `rgba(${tone},.35)`); g.addColorStop(1, "rgba(0,0,0,0)"); c.fillStyle = g; c.fillRect(x + dx - rad, y + dy - rad, rad * 2, rad * 2);
      }
    }
    for (let i = 0; i < 2600; i++) {
      const x = r() * s, y = r() * s, l = 3 + r() * 6, g = 80 + Math.floor(r() * 110);
      c.strokeStyle = `rgba(${40 + Math.floor(r() * 40)},${g + 40},${30 + Math.floor(r() * 30)},.85)`; c.lineWidth = 1;
      c.beginPath(); c.moveTo(x, y); c.lineTo(x + (r() - 0.5) * 2, y - l); c.stroke();
    }
  } },
  // Putting green (David 2026-12-06): short, smooth, brighter than main turf, with mowing stripes so it reads as a green
  putting_green: { ft: 8, paint: (c, s, r) => {
    c.fillStyle = "#5fb043"; c.fillRect(0, 0, s, s);
    const bands = 4, bw = s / bands;
    for (let i = 0; i < bands; i++) { c.fillStyle = i % 2 ? "rgba(255,255,255,.07)" : "rgba(20,60,10,.08)"; c.fillRect(i * bw, 0, bw, s); }
    for (let i = 0; i < 5200; i++) { const t = r(); c.fillStyle = t < 0.5 ? `rgba(${120 + r() * 50},${190 + r() * 40},${90 + r() * 30},.55)` : `rgba(${40 + r() * 25},${110 + r() * 30},${30 + r() * 20},.5)`; c.fillRect(r() * s, r() * s, 1, 1); }
  } },
  // pavers in every colour (Tan blend is "pavers"): see PAVER_COLORS
  ...Object.fromEntries(PAVER_COLORS.filter((pc) => !pc.photo && pc.lo && pc.hi && pc.mortar).map((pc): [string, Painter] => [pc.key, { ft: 4, paint: (c, s, r) => {
    const lo = pc.lo!, hi = pc.hi!;
    c.fillStyle = pc.mortar!; c.fillRect(0, 0, s, s);
    const rows = 4, h = s / rows, w = s / 3;
    for (let y = 0; y < rows; y++) for (let x = -1; x < 4; x++) {
      const ox = (y % 2) * (w / 2), t = r();
      c.fillStyle = `rgb(${lo.map((l, i) => Math.round(l + (hi[i] - l) * t)).join(",")})`;
      c.fillRect(x * w + ox + 1.5, y * h + 1.5, w - 3, h - 3);
      for (let k = 0; k < 40; k++) { c.fillStyle = `rgba(40,35,30,${r() * 0.16})`; c.fillRect(x * w + ox + r() * w, y * h + r() * h, 2, 2); }
    }
  } }])),
  concrete: { ft: 4, paint: (c, s, r) => {
    c.fillStyle = "#b8b6b0"; c.fillRect(0, 0, s, s);
    for (let i = 0; i < 2500; i++) { const t = 150 + r() * 70; c.fillStyle = `rgba(${t},${t},${t - 5},.6)`; c.fillRect(r() * s, r() * s, 1.5, 1.5); }
  } },
  gravel: { ft: 2, paint: (c, s, r) => {
    c.fillStyle = "#9c8a72"; c.fillRect(0, 0, s, s);
    for (let i = 0; i < 700; i++) {
      const t = 110 + r() * 110;
      c.fillStyle = `rgb(${t + 20},${t + 5},${t - 15})`;
      c.beginPath(); c.ellipse(r() * s, r() * s, 1.5 + r() * 3, 1.2 + r() * 2.5, r() * 3, 0, 7); c.fill();
    }
  } },
  planter: { ft: 3, paint: (c, s, r) => {
    c.fillStyle = "#5b3d27"; c.fillRect(0, 0, s, s);
    for (let i = 0; i < 900; i++) { c.strokeStyle = `rgba(${110 + r() * 60},${70 + r() * 40},${40 + r() * 20},.8)`; c.lineWidth = 1.5;
      const x = r() * s, y = r() * s, a = r() * 6.3; c.beginPath(); c.moveTo(x, y); c.lineTo(x + Math.cos(a) * 5, y + Math.sin(a) * 5); c.stroke(); }
  } },
  pergola: { ft: 2, paint: (c, s) => {
    c.fillStyle = "rgba(124,58,237,.18)"; c.fillRect(0, 0, s, s);
    c.fillStyle = "#6b4f3a"; for (let x = 0; x < s; x += s / 4) c.fillRect(x, 0, s / 14, s);
  } },
  // A covered patio from above (David 2026-12-06): light roof boards
  patio: { ft: 4, paint: (c, s, r) => {
    c.fillStyle = "#d6d0c4"; c.fillRect(0, 0, s, s);
    const n = 8, w = s / n;
    for (let i = 0; i < n; i++) { const t = 200 + Math.floor(r() * 25); c.fillStyle = `rgb(${t},${t - 6},${t - 16})`; c.fillRect(i * w + 1, 0, w - 2, s); }
  } },
  // The house from above: grey roof shingles in staggered rows
  house: { ft: 4, paint: (c, s, r) => {
    c.fillStyle = "#9aa1a9"; c.fillRect(0, 0, s, s);
    const rows = 6, h = s / rows, w = s / 4;
    for (let y = 0; y < rows; y++) for (let x = -1; x < 5; x++) {
      const t = 150 + Math.floor(r() * 30); c.fillStyle = `rgb(${t},${t + 4},${t + 10})`;
      c.fillRect(x * w + (y % 2) * (w / 2) + 1, y * h + 1, w - 2, h - 2);
    }
  } },
  demo: { ft: 2, paint: (c, s) => {
    c.fillStyle = "rgba(220,38,38,.18)"; c.fillRect(0, 0, s, s);
    c.strokeStyle = "#dc2626"; c.lineWidth = 3;
    for (let k = -s; k < s * 2; k += s / 4) { c.beginPath(); c.moveTo(k, 0); c.lineTo(k + s, s); c.stroke(); }
  } },
};

/** Built-in patterns that are pictures (the paver and travertine colours made from David's photos), each 12 ft square. */
const PHOTOS: Record<string, { url: string; ft: number }> = Object.fromEntries(SURFACE_COLORS.filter((pc) => pc.photo).map((pc) => [pc.key, { url: pc.photo!, ft: 12 }]));

/** A built-in pattern for a shape type, or null when the type keeps a plain colour. */
export function builtInFill(category: string): Fill | null {
  const photo = PHOTOS[category];
  if (photo) return { key: `b-${category}`, ...photo };
  const p = PAINTERS[category];
  if (!p || typeof document === "undefined") return null;
  let url = cache.get(category);
  if (!url) {
    const s = 192, cv = document.createElement("canvas");
    cv.width = cv.height = s;
    const c = cv.getContext("2d");
    if (!c) return null;
    p.paint(c, s, rng(category.length * 7919 + 17));
    url = cv.toDataURL("image/png");
    cache.set(category, url);
  }
  return { key: `b-${category}`, url, ft: p.ft };
}

/** A plain see-through colour (Price book › Design tool › Plain colour). */
export function solidFill(color: string): Fill | null {
  if (typeof document === "undefined") return null;
  const key = `c-${color.slice(1)}`;
  let url = cache.get(key);
  if (!url) {
    const cv = document.createElement("canvas");
    cv.width = cv.height = 8;
    const c = cv.getContext("2d");
    if (!c) return null;
    c.globalAlpha = 0.55; c.fillStyle = color; c.fillRect(0, 0, 8, 8);
    url = cv.toDataURL("image/png");
    cache.set(key, url);
  }
  return { key, url, ft: 4 };
}

/** Pictures from Settings › Drawing shapes › Fill colours & textures, so a shape's "f:<id>" fill can be drawn anywhere. */
const custom = new Map<string, { url: string; ft: number }>();
export function registerFills(list: DrawFill[]) { for (const f of list) if (f.img) custom.set(f.id, { url: f.img, ft: f.ft && f.ft > 0 ? f.ft : 4 }); }
/** A fill key ("#hex", "p:pattern", "f:id") as a pattern */
export function fillFromKey(key: string): Fill | null {
  if (key.startsWith("#")) return solidFill(key);
  if (key.startsWith("p:")) return builtInFill(key.slice(2));
  const c = key.startsWith("f:") ? custom.get(key.slice(2)) : undefined;
  return c ? { key: `f-${key.slice(2)}`, url: c.url, ft: c.ft } : null;
}
/** The fill a shape stores, else the fill a fill choice stands for */
export const fillOfChoice = (f: DrawFill): Fill | null => (f.img ? { key: `f-${f.id}`, url: f.img, ft: f.ft ?? 4 } : f.pattern ? builtInFill(f.pattern) : f.color ? solidFill(f.color) : null);

/**
 * What a shape is filled with: the fill picked for the shape itself (Fill tool or Style), else its first item with a fill set in the price book (a pattern or plain colour) or a
 * drawing swatch picture, else the built-in pattern for its type.
 */
export function fillFor(s: Shape, products: Map<string, SwatchProduct>): Fill | null {
  const f = baseFillFor(s, products);
  // Belgard Dimensions 12 and Dimensions 18 are laid in their own 3-piece patterns (David 2026-12-24), in whichever paver colour was picked;
  // every other paver keeps the 6x6 + 6x9 pattern
  if (f?.key.startsWith("b-pavers") && f.url.startsWith("/pavers/pavers-")) {
    const names = s.items.map((it) => products.get(it.productId)?.name ?? "");
    const d = names.find((n) => DIMENSIONS.some((x) => x.re.test(n)));
    const look = d ? DIMENSIONS.find((x) => x.re.test(d))! : null;
    if (look) return { key: `b-${look.dir}-${f.key.slice(2)}`, url: f.url.replace("/pavers/", `/pavers/${look.dir}/`), ft: look.ft, h: look.h };
  }
  return f;
}
/** Belgard's Dimensions pavers with their own laying pattern (tiles in public/pavers/<dir>/, same colour file names as the basic pavers).
 *  Dimensions 12: 6x12, 12x12, 12x18 in, repeats every 6 ft. Dimensions 18: 9x18, 18x18, 18x27 in, repeats on a slant, so its tile is 30 ft x 15 ft. */
export const DIMENSIONS: { dir: string; re: RegExp; ft: number; h?: number }[] = [
  { dir: "d12", re: /dimensions?\s*-?\s*12\b/i, ft: 12 },
  { dir: "d18", re: /dimensions?\s*-?\s*18\b/i, ft: 30, h: 15 },
];

function baseFillFor(s: Shape, products: Map<string, SwatchProduct>): Fill | null {
  if (s.kind !== "area") return null;
  if (s.fill) { const f = fillFromKey(s.fill); if (f) return f; }
  // Pavers or turf filled over ground prep (David 2026-12-11): the look comes from the items that show on top, not the prep under them
  const catOf = (id: string) => { const p = products.get(id); return p?.name && p.unit ? layerCategory({ name: p.name, unit: p.unit, section: p.section ?? null, draw: p.draw ?? null }) : null; };
  // a putting green's fringe turf never sets the green's own look
  const ranked = s.items.filter((it) => !it.fringe).map((it) => ({ it, c: catOf(it.productId) })), top = Math.max(0, ...ranked.map((x) => (x.c ? surfaceRank(x.c) : 0)));
  const showing = top > 0 ? ranked.filter((x) => x.c && surfaceRank(x.c) === top) : ranked;
  for (const { it, c } of showing) {
    const p = products.get(it.productId), pat = p?.draw?.pattern;
    if (pat === "none") return p?.draw?.fill ? solidFill(p.draw.fill) : null;
    if (pat) return builtInFill(pat);
    if (p?.swatch) return { key: `p-${p.id}`, url: `/settings/price-book/swatch/${p.id}${p.v ? `?v=${p.v}` : ""}`, ft: p.swatchFt && p.swatchFt > 0 ? p.swatchFt : 4 };
    // the item on top has no look of its own: it shows its type's look, not the look of an item under it (2026-12-14)
    if (top > 0 && c && builtInFill(c)) return builtInFill(c);
  }
  // older drawings saved a putting green item as turf: it still gets the putting green look (David 2026-12-06)
  if (s.category === "turf" && s.items.some((it) => !it.fringe && isPuttName(products.get(it.productId)?.name ?? ""))) return builtInFill("putting_green");
  if (top > 0 && surfaceRank(s.category) < top) return builtInFill(showing[0].c!);
  return builtInFill(s.category);
}

/** Feet per screen pixel at a latitude and zoom (Web Mercator). */
export const ftPerPx = (lat: number, zoom: number) => (156543.03392 * Math.cos((lat * Math.PI) / 180)) / 2 ** zoom * 3.280839895;
