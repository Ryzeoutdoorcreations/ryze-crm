/**
 * Gallery details (David 2026-12-09): sort finished jobs by more than the product style, e.g. paver color or turf type.
 * Everything is read from the job's signed quote, nothing is typed in by hand:
 *  - price book lines that belong to a style ("Artificial Turf- Olive Blend" → Turf · Type · Olive Blend),
 *    leaving out labor, demo, infill and other add-on lines,
 *  - color and material picks on those lines (Paver color: Tierra Norte),
 *  - the paver colours painted on the quote's site drawings,
 *  - the 3D pergola designer (top, colors) and the BBQ island / fire pit builder (countertop, stucco, stone).
 * A detail sits under the style(s) whose words match it, using the same words as Settings > Gallery.
 */
import { stylesInText, type StyleWords } from "./gallery-words";
import { pergolasOf } from "./pergola-design";
import { cleanBbq } from "./bbq-design";
import { paverOf, type Shape } from "./site-drawing";

export type GalleryDetail = { style: string; group: string; value: string };

export type DetailLine = {
  name: string; section: string | null; designKey: string | null;
  picks: { group: string; option: string | null }[];
};

/** Lines that are work or add-ons, not the product the homeowner sees. */
const NOT_A_PRODUCT = /install|labor|\bdemo\b|removal|\bprep\b|operations|logistics|permit|terms|maintenance|package|repair|\bextras?\b|infill|base (material|price)|\bweed|fabric|gopher|irrigation|drain|delivery|disposal|haul|\bkit\b|door|drawer|trash|connection|discount|\bfees?\b|\bsand\b|gravel|transformer|\bwire\b/i;

/** "Artificial Turf- Olive Blend" → "Olive Blend"; "Paver- Phoenix Paver Holland" → "Phoenix Paver Holland". */
export function cleanName(name: string, styles: StyleWords[]) {
  let v = name.replace(/\s+/g, " ").trim();
  const m = v.match(/^([^-–:]{2,30}?)\s*[-–:]\s+(.+)$/);
  if (m && stylesInText(m[1], styles).length) v = m[2];
  v = v.replace(/,\s*\d[\d.,]*\s*(sq ?ft|lin ?ft|ft|tons?|rolls?)\b.*$/i, "").trim();
  return v.length > 40 ? `${v.slice(0, 39).trim()}…` : v;
}

/** The details of one job, from its signed option's lines, its site drawings and its 3D designs. */
export function jobDetails(p: { lines: DetailLine[]; drawings: unknown[]; pergola: unknown; bbq: unknown }, styles: StyleWords[]): GalleryDetail[] {
  const out: GalleryDetail[] = [];
  const seen = new Set<string>();
  const add = (keys: string[], group: string, value: string | null | undefined) => {
    const v = (value ?? "").trim();
    if (!v || /^none$/i.test(v)) return;
    for (const style of keys) {
      const k = `${style}|${group}|${v.toLowerCase()}`;
      if (!seen.has(k)) { seen.add(k); out.push({ style, group, value: v }); }
    }
  };
  const of = (text: string) => stylesInText(text, styles);

  for (const l of p.lines) {
    if (l.designKey) continue; // the 3D designers' own lines: read from the design below
    const keys = of([l.section, l.name].filter(Boolean).join(" "));
    if (keys.length && !NOT_A_PRODUCT.test(l.name)) add(keys, "Type", cleanName(l.name, styles));
    // Jobber-era pergola lines ("Pergola- Lattice Top Pergola Base Price") still say which top it was.
    const top = /lattice/i.test(l.name) ? "Lattice top" : /solid/i.test(l.name) ? "Solid top" : null;
    if (top) add(keys.filter((k) => of("pergola").includes(k)), "Top", top);
    for (const s of l.picks) add(keys.length ? keys : of(s.group), s.group, s.option);
  }

  const pavers = of("pavers");
  for (const d of p.drawings) {
    const shapes = (d as { shapes?: Shape[] } | null)?.shapes;
    if (!Array.isArray(shapes)) continue;
    for (const s of shapes) {
      const c = s && typeof s === "object" ? paverOf(s) : null;
      if (c && !c.borderOnly) add(pavers, c.key.startsWith("trav_") ? "Travertine color" : "Paver color", c.name);
    }
  }

  const pergolaKeys = of("pergola");
  for (const g of pergolasOf(p.pergola)) {
    add(pergolaKeys, "Top", g.top === "solid" ? "Solid top" : g.top === "lattice" ? "Lattice top" : null);
    add(pergolaKeys, "Color", g.postColor);
    if (g.rafterColor !== g.postColor) add(pergolaKeys, "Color", g.rafterColor);
    if (g.top === "solid") add(pergolaKeys, "Color", g.coverColor);
  }

  if (p.bbq && typeof p.bbq === "object") {
    const b = cleanBbq(p.bbq);
    const kitchen = b.islands.length ? of("outdoor kitchen bbq island") : [];
    const pits = b.firepits.length ? of("fire pit") : [];
    const looks = [b, ...b.islands.map((i) => i.look).filter((x): x is NonNullable<typeof x> => !!x)];
    // Which finish each part uses (an island side with no pick is stucco), so a stone-only island doesn't list a stucco color.
    const faces = b.islands.flatMap((i) => (Object.values(i.faces).length ? Object.values(i.faces) : ["stucco"]));
    const uses = (keys: string[], finishes: string[]) => (f: string) => (finishes.includes(f) ? keys : []);
    const kit = uses(kitchen, faces), pit = uses(pits, b.firepits.map((f) => f.finish));
    for (const l of looks) {
      add(kitchen, "Countertop", l.counterColor);
      add([...kit("stucco"), ...pit("stucco")], "Stucco", l.stuccoColor);
      add([...kit("stone"), ...pit("stone")], "Stone", l.stoneColor);
    }
    add(pits, "Countertop", b.capColor || b.counterColor);
  }
  return out;
}
