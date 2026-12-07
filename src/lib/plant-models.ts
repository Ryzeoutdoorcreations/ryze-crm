/**
 * 3D plant models (David 2026-12-06): each tree / plant item in the price book can pick how it looks in the site drawing's
 * View in 3D (and its top-view symbol on the drawing and quote picture). A single plant on a drawing can pick its own.
 * Nothing picked = guessed from the item's name, then its size (5 ft or more is a tree), as before.
 * Arizona desert landscaping first: palms, mesquite, palo verde, citrus, saguaro, agave, Texas sage, lantana…
 */
export type PlantModelKey =
  | "shade_tree" | "mesquite" | "palo_verde" | "citrus" | "ficus_column" | "fan_palm" | "date_palm" | "pygmy_palm"
  | "saguaro" | "barrel" | "prickly_pear" | "ocotillo" | "agave" | "red_yucca"
  | "round_shrub" | "texas_sage" | "flowering" | "lantana" | "grass";

export type PlantModel = { key: PlantModelKey; label: string; group: "Trees" | "Palms" | "Cactus & succulents" | "Shrubs & flowers"; tree: boolean; hint: string };

export const PLANT_MODELS: PlantModel[] = [
  { key: "shade_tree", label: "Shade tree", group: "Trees", tree: true, hint: "Round leafy canopy (ash, oak, elm, sissoo)" },
  { key: "mesquite", label: "Mesquite", group: "Trees", tree: true, hint: "Wide, low, spreading canopy on twisty trunks" },
  { key: "palo_verde", label: "Palo Verde", group: "Trees", tree: true, hint: "Green trunk, airy canopy, yellow blooms" },
  { key: "citrus", label: "Citrus tree", group: "Trees", tree: true, hint: "Dense round tree with fruit" },
  { key: "ficus_column", label: "Ficus column", group: "Trees", tree: true, hint: "Tall, narrow, dense column (privacy screen)" },
  { key: "fan_palm", label: "Fan palm", group: "Palms", tree: true, hint: "Tall trunk, fan leaves (Mexican fan palm)" },
  { key: "date_palm", label: "Date / Queen palm", group: "Palms", tree: true, hint: "Thick trunk, long feather fronds" },
  { key: "pygmy_palm", label: "Pygmy date palm (multi-trunk)", group: "Palms", tree: true, hint: "Several short trunks with feather crowns" },
  { key: "saguaro", label: "Saguaro", group: "Cactus & succulents", tree: false, hint: "Tall column cactus with arms" },
  { key: "barrel", label: "Barrel cactus", group: "Cactus & succulents", tree: false, hint: "Round ribbed cactus" },
  { key: "prickly_pear", label: "Prickly pear", group: "Cactus & succulents", tree: false, hint: "Flat paddle cactus" },
  { key: "ocotillo", label: "Ocotillo", group: "Cactus & succulents", tree: false, hint: "Tall thin canes with red tips" },
  { key: "agave", label: "Agave", group: "Cactus & succulents", tree: false, hint: "Blue-green rosette (agave, aloe, yucca)" },
  { key: "red_yucca", label: "Red yucca", group: "Cactus & succulents", tree: false, hint: "Grassy clump with tall red flower spikes" },
  { key: "round_shrub", label: "Round shrub", group: "Shrubs & flowers", tree: false, hint: "Green leafy bush (boxwood, jasmine, myrtle)" },
  { key: "texas_sage", label: "Texas sage", group: "Shrubs & flowers", tree: false, hint: "Silver-green bush with purple flowers" },
  { key: "flowering", label: "Flowering shrub", group: "Shrubs & flowers", tree: false, hint: "Leafy bush with blooms (bougainvillea, esperanza)" },
  { key: "lantana", label: "Lantana / groundcover", group: "Shrubs & flowers", tree: false, hint: "Low spreading mound with yellow flowers" },
  { key: "grass", label: "Ornamental grass", group: "Shrubs & flowers", tree: false, hint: "Fountain of thin blades (deer grass, muhly)" },
];
export const PLANT_GROUPS = ["Trees", "Palms", "Cactus & succulents", "Shrubs & flowers"] as const;
export const isPlantModel = (v: unknown): v is PlantModelKey => typeof v === "string" && PLANT_MODELS.some((m) => m.key === v);
export const plantModel = (k: PlantModelKey) => PLANT_MODELS.find((m) => m.key === k)!;
/** The picture shown in the pickers (rendered from the 3D model itself). */
export const plantThumb = (k: PlantModelKey) => `/plant-models/${k}.png`;

const TREE_WORDS = /tree|palm|\bbox\b|mesquite|palo verde|oak|\bash\b|elm|pine|olive|acacia|ironwood|sissoo|willow|eucalyptus|citrus|orange|lemon|ficus/;
const PLANT_WORDS = /plant|shrub|bush|gallon|\bgal\b|agave|aloe|cactus|cacti|succulent|yucca|grass|flower|lantana|sage|bougainvillea|rosemary|lavender|hesperaloe|ruellia|emu|jasmine|boxwood|hedge|groundcover|perennial|annual/;

/** What the name and size suggest when nothing was picked (the old guess, with the specific looks found first). */
export function guessPlantModel(name: string, size: number): PlantModelKey {
  const n = name.toLowerCase();
  if (/saguaro/.test(n)) return "saguaro";
  if (/prickly|opuntia|nopal/.test(n)) return "prickly_pear";
  if (/ocotillo/.test(n)) return "ocotillo";
  if (/barrel|golden ball|cactus|cacti/.test(n)) return "barrel";
  if (/pygmy|pigmy|roebelenii|multi.?trunk palm/.test(n)) return "pygmy_palm";
  if (/queen palm|date palm|sago|canary/.test(n)) return "date_palm";
  if (/palm/.test(n)) return "fan_palm";
  if (/mesquite/.test(n)) return "mesquite";
  if (/palo verde|desert museum|palo brea/.test(n)) return "palo_verde";
  if (/ficus|columnar|column/.test(n) && /column/.test(n)) return "ficus_column";
  if (/citrus|orange|lemon|\blime\b|grapefruit|tangerine|kumquat/.test(n)) return "citrus";
  if (/hesperaloe|red yucca/.test(n)) return "red_yucca";
  if (/agave|aloe|yucca|desert spoon|sotol|succulent|dasylirion/.test(n)) return "agave";
  if (/grass|muhly|fountain/.test(n)) return "grass";
  if (/sage|cenizo|leucophyllum/.test(n)) return "texas_sage";
  if (/lantana|groundcover|ground cover|verbena|dalea/.test(n)) return "lantana";
  if (/bougainvillea|flower|bloom|rose|hibiscus|bird of paradise|ruellia|emu|perennial|annual|tecoma|esperanza|yellow bells|oleander|lavender/.test(n)) return "flowering";
  if (TREE_WORDS.test(n)) return "shade_tree";
  if (PLANT_WORDS.test(n)) return "round_shrub";
  return size >= 5 ? "shade_tree" : "round_shrub";
}

/** The look for one plant on a drawing: its own pick, else its price book item's, else the guess. */
export function plantModelOf(s: { plant?: PlantModelKey | null; size?: number | null }, product: { name?: string; draw?: { plant?: PlantModelKey } | null } | null | undefined, label = "", size = 5): PlantModelKey {
  return s.plant ?? product?.draw?.plant ?? guessPlantModel(product?.name || label, size);
}

/** Flower colour for blooming looks, from the item's name (lantana yellow, bougainvillea magenta, sage purple…). */
export function bloomColor(k: PlantModelKey, name: string): string {
  const n = name.toLowerCase();
  if (k === "texas_sage") return "#8b5cf6";
  if (/lantana|esperanza|tecoma|yellow|marigold|brittlebush/.test(n)) return "#f59e0b";
  if (/sage|lavender|ruellia|emu|purple|verbena|dalea/.test(n)) return "#8b5cf6";
  if (/white/.test(n)) return "#f8fafc";
  if (/orange|bird of paradise/.test(n)) return "#f97316";
  if (/red|hibiscus/.test(n)) return "#dc2626";
  if (k === "lantana") return "#f59e0b";
  return "#db2777";
}

/**
 * Top-view symbol on the drawing and quote picture: SVG paths drawn in a circle of radius 1 round (0, 0).
 * `fill` / `stroke` colours; the editor and the canvas picture both draw these.
 */
export type GlyphPart = { d: string; fill?: string; stroke?: string; w?: number };
const f2 = (v: number) => Math.round(v * 1000) / 1000;
const pt = (a: number, r: number) => `${f2(Math.cos(a) * r)},${f2(Math.sin(a) * r)}`;
const circle = (x: number, y: number, r: number) => `M${f2(x + r)},${f2(y)}A${f2(r)},${f2(r)} 0 1 0 ${f2(x - r)},${f2(y)}A${f2(r)},${f2(r)} 0 1 0 ${f2(x + r)},${f2(y)}Z`;
const star = (n: number, ro: number, ri: number, turn = 0) => "M" + Array.from({ length: n * 2 }, (_, i) => pt(turn + (i / (n * 2)) * Math.PI * 2, i % 2 ? ri : ro)).join("L") + "Z";
const scallop = (n: number, r: number, bump: number) => {
  let d = `M${pt(0, r)}`;
  for (let i = 0; i < n; i++) { const a1 = ((i + 0.5) / n) * Math.PI * 2, a2 = ((i + 1) / n) * Math.PI * 2; d += `Q${pt(a1, r + bump)} ${pt(a2, r)}`; }
  return d + "Z";
};
const spokes = (n: number, r0: number, r1: number, turn = 0) => Array.from({ length: n }, (_, i) => { const a = turn + (i / n) * Math.PI * 2; return `M${pt(a, r0)}L${pt(a, r1)}`; }).join("");
const dots = (n: number, r: number, size: number) => Array.from({ length: n }, (_, i) => { const a = i * 2.39996, rr = r * Math.sqrt((i + 0.5) / n); return circle(Math.cos(a) * rr, Math.sin(a) * rr, size); }).join("");

export function plantGlyph(k: PlantModelKey, name = ""): GlyphPart[] {
  const g = "#15803d", lg = "#16a34a";
  switch (k) {
    case "fan_palm": case "date_palm": {
      const n = k === "fan_palm" ? 10 : 12, parts: GlyphPart[] = [{ d: circle(0, 0, 1), fill: "rgba(255,255,255,.9)", stroke: "rgba(21,128,61,.35)", w: 1 }];
      let fr = "";
      for (let i = 0; i < n; i++) {
        const a = (i / n) * Math.PI * 2;
        fr += `M0,0L${pt(a, 0.98)}`;
        for (const t of [0.35, 0.55, 0.75]) { fr += `M${pt(a, t)}L${pt(a - 0.28, t + 0.17)}M${pt(a, t)}L${pt(a + 0.28, t + 0.17)}`; }
      }
      parts.push({ d: fr, stroke: k === "fan_palm" ? "#3f7d2a" : g, w: 1.2 }, { d: circle(0, 0, 0.12), fill: "#7c5a3a" });
      return parts;
    }
    case "pygmy_palm": {
      const parts: GlyphPart[] = [];
      for (const [cx, cy] of [[-0.42, -0.3], [0.45, -0.25], [0, 0.48]] as const) {
        let fr = "";
        for (let i = 0; i < 9; i++) { const a = (i / 9) * Math.PI * 2; fr += `M${f2(cx)},${f2(cy)}L${f2(cx + Math.cos(a) * 0.5)},${f2(cy + Math.sin(a) * 0.5)}`; }
        parts.push({ d: circle(cx, cy, 0.5), fill: "rgba(255,255,255,.85)", stroke: "rgba(21,128,61,.35)", w: 1 }, { d: fr, stroke: g, w: 1.1 }, { d: circle(cx, cy, 0.08), fill: "#7c5a3a" });
      }
      return parts;
    }
    case "ficus_column": return [{ d: scallop(10, 0.85, 0.15), fill: "#4f7d36", stroke: "#2f5a22", w: 1.6 }, { d: scallop(7, 0.45, 0.12), fill: "none", stroke: "#86b86a", w: 1 }];
    case "saguaro": return [{ d: circle(0, 0, 0.55), fill: "#6b8f4e", stroke: "#3f5f2c", w: 1.4 }, { d: spokes(12, 0.2, 0.55), stroke: "#3f5f2c", w: 0.8 }, { d: circle(0.75, 0, 0.22) + circle(-0.7, 0.2, 0.2), fill: "#6b8f4e", stroke: "#3f5f2c", w: 1 }];
    case "barrel": return [{ d: circle(0, 0, 0.9), fill: "#5f8f4e", stroke: "#3f5f2c", w: 1.4 }, { d: spokes(14, 0.25, 0.9), stroke: "#3f5f2c", w: 0.8 }, { d: dots(8, 0.25, 0.07), fill: "#facc15" }];
    case "prickly_pear": return [
      { d: circle(-0.35, -0.3, 0.42) + circle(0.4, -0.15, 0.4) + circle(0.05, 0.45, 0.42), fill: "#7aa35a", stroke: "#3f5f2c", w: 1.2 },
      { d: dots(10, 0.8, 0.03), fill: "#facc15" }];
    case "ocotillo": return [{ d: spokes(11, 0.05, 1, 0.2), stroke: "#57534e", w: 1.4 }, { d: Array.from({ length: 11 }, (_, i) => circle(Math.cos(0.2 + (i / 11) * Math.PI * 2) * 0.95, Math.sin(0.2 + (i / 11) * Math.PI * 2) * 0.95, 0.07)).join(""), fill: "#dc2626" }];
    case "agave": return [{ d: star(10, 1, 0.3), fill: "#9fb8a0", stroke: "#4d6b52", w: 1.2 }, { d: star(7, 0.6, 0.18, 0.3), fill: "#7f9c7a", stroke: "#4d6b52", w: 1 }];
    case "red_yucca": return [{ d: spokes(22, 0.08, 0.85), stroke: "#4d6b52", w: 1 }, { d: circle(0.6, -0.5, 0.09) + circle(-0.55, -0.6, 0.09) + circle(0.1, 0.75, 0.09), fill: "#dc2626" }];
    case "grass": return [{ d: circle(0, 0, 0.9), fill: "rgba(190,180,120,.35)", stroke: "#a3a35a", w: 1 }, { d: spokes(26, 0.05, 0.92), stroke: "#8a8a3f", w: 0.8 }];
    case "round_shrub": return [{ d: scallop(9, 0.85, 0.22), fill: "rgba(134,239,172,.45)", stroke: g, w: 1.4 }, { d: scallop(6, 0.4, 0.12), fill: "none", stroke: lg, w: 1 }];
    case "texas_sage": case "flowering": case "lantana": {
      const leaf = k === "texas_sage" ? "rgba(186,200,180,.7)" : "rgba(134,239,172,.45)", edge = k === "texas_sage" ? "#6b7f68" : g;
      return [{ d: scallop(k === "lantana" ? 12 : 9, 0.85, 0.2), fill: leaf, stroke: edge, w: 1.4 }, { d: dots(k === "lantana" ? 14 : 10, 0.75, 0.09), fill: bloomColor(k, name) }];
    }
    case "palo_verde": return [{ d: circle(0, 0, 1), fill: "rgba(217,249,157,.5)", stroke: "#65a30d", w: 1.4 }, { d: spokes(10, 0, 0.92), stroke: "#65a30d", w: 1 }, { d: dots(14, 0.85, 0.06), fill: "#facc15" }];
    case "citrus": return [{ d: circle(0, 0, 1), fill: "rgba(255,255,255,.92)", stroke: g, w: 1.6 }, { d: scallop(8, 0.7, 0.15), fill: "none", stroke: lg, w: 1 }, { d: dots(7, 0.7, 0.1), fill: "#f97316" }];
    case "mesquite": return [{ d: scallop(11, 0.88, 0.14), fill: "rgba(255,255,255,.92)", stroke: "#4d7c0f", w: 1.6 }, { d: spokes(7, 0, 0.8, 0.3) + `M0,0L${pt(1.2, 0.6)}`, stroke: "#78350f", w: 1.1 }];
    case "shade_tree": default:
      return [{ d: circle(0, 0, 1), fill: "rgba(255,255,255,.92)", stroke: g, w: 1.6 }, { d: spokes(10, 0, 0.92), stroke: g, w: 1 },
        { d: Array.from({ length: 10 }, (_, i) => { const a = ((i + 0.5) / 10) * Math.PI * 2; return circle(Math.cos(a) * 0.62, Math.sin(a) * 0.62, 0.2); }).join(""), fill: "none", stroke: lg, w: 1 }];
  }
}

/** Top view of the putting green cup & flag (David 2026-12-06): the cup with a little black and white checkered flag. */
export function flagGlyph(): GlyphPart[] {
  let dark = "", light = "";
  const x0 = 0.05, y0 = -0.9, sq = 0.2;
  for (let i = 0; i < 4; i++) for (let j = 0; j < 3; j++) { const d = `M${f2(x0 + i * sq)},${f2(y0 + j * sq)}h${sq}v${sq}h${-sq}Z`; if ((i + j) % 2) light += d; else dark += d; }
  return [{ d: circle(0, 0, 0.95), fill: "rgba(255,255,255,.9)", stroke: "#334155", w: 1.4 }, { d: circle(0, 0, 0.32), fill: "#111827" },
    { d: `M0,0L${x0},${y0}`, stroke: "#111827", w: 1.4 }, { d: dark, fill: "#111827" }, { d: light, fill: "#ffffff", stroke: "#111827", w: 0.6 }];
}
