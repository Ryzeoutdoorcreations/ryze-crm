/**
 * 3D BBQ island & fire pit builder (David, 2026-12-03). Same idea as the 3D pergola designer: the rep builds the outdoor
 * kitchen with the client on the iPad, the design is saved on the quote (QuoteOption.bbqDesign, each option its own; picture in QuoteImage source
 * "bbq3d"), it fills the quote lines by itself, shows on the customer proposal, and goes to the crew on the job.
 *
 * What David asked for:
 *  - islands 3 ft deep (standard), longer or shorter in 1 ft steps only; straight or L shaped; a second (or third)
 *    separate island in the same model;
 *  - stucco or stacked stone facing, picked side by side;
 *  - countertop style and color;
 *  - an optional raised backsplash with bar seating;
 *  - the grill and accessories come from the price book's BBQ Kitchen items and can be dragged around on the 3D model;
 *  - a fire pit builder in the same tool: square or rectangle, built like the islands (stucco or stacked stone, countertop
 *    cap), no taller than 20″, priced like an island per linear foot of ONE side only, the longest side
 *    (a 4×4 pit = 4 lin ft; David, 2026-12-14; was the outside perimeter).
 *
 * Shared by the server and the browser: no database code here.
 */
import { NONE, parseColors, parseList, type ColorChoice } from "./pergola-design";
export { NONE, parseColors, parseList };
export { swatchBg } from "./pergola-design";
export type { ColorChoice };

// ───────────── Sizes (feet) ─────────────
/** Standard island depth (David: 3 ft). */
export const DEPTH = 3;
/** Countertop height (36″) and raised bar height (42″). */
export const COUNTER_H = 3;
export const BAR_H = 3.5;
export const TOP_T = 0.125; // 1½″ countertop
export const LIMITS = { minLength: 4, maxLength: 30, minLeg: 5, maxLeg: 20, maxIslands: 3, maxFirepits: 2, maxItems: 30, yard: 40 };
export const PREVIEW_LENGTH = 10;

// ───────────── The design ─────────────
export type Finish = "stucco" | "stone";
/** A side of an island. Straight: front, back, left, right. L shape adds the leg's inside and end; the leg's outside is left or right. */
export type FaceKey = "front" | "back" | "left" | "right" | "legInner" | "legEnd";
/** "main" = the cook side (front), "leg" = the cook side of an L's leg; the rest are the other sides of the island (David 2026-12-03: items can go on any side). */
export type Run = "main" | "leg" | "back" | "left" | "right" | "legEnd";
export const RUNS: Run[] = ["main", "leg", "back", "left", "right", "legEnd"];
/** One price book item placed on an island: which run, and where its center is (feet from the start of the run). */
export type Placed = { uid: string; productId: string; island: number; run: Run; at: number;
  /** Doors, drawers and other front items: how far (feet) it sits below its usual spot just under the countertop (David 2026-12-06: move them up and down). */
  drop?: number };
/** Up/down step for front items (feet): 1″. */
export const DROP_STEP = 1 / 12;
export type Island = {
  /** Feet, whole feet only. null = not set yet (the preview shows 10 ft). */
  length: number | null;
  shape: "straight" | "L";
  /** L shape: the leg's outside length (feet, includes the 3 ft corner) and which end it's on. */
  legLength: number;
  legSide: "left" | "right";
  faces: Partial<Record<FaceKey, Finish>>;
  /** Raised backsplash with bar seating along the back (and along the outside of the L's leg). */
  bar: boolean;
  barLeg: boolean;
  /** Its own countertop, stucco and stone picks (islands after the first; David 2026-12-03). Missing = same as island 1. */
  look?: IslandLook | null;
  /** Where it sits in the yard (center of the main run, feet) and which way it faces (degrees, 0 = cook side toward the front). */
  x: number;
  z: number;
  rot: 0 | 90 | 180 | 270;
};
export type FirepitStyle = "square" | "rect";
/** Fire pit height limits (feet): David, no taller than 20″. */
export const PIT_HEIGHT = { min: 12 / 12, max: 20 / 12, std: 18 / 12 };
export type Firepit = {
  /** Square or rectangle; same build as the islands (steel frame, stucco or stacked stone, countertop cap). null = not picked yet. */
  style: FirepitStyle | null;
  /** Outside size in feet: length (side to side) and width (front to back). A square uses length for both. */
  length: number;
  width: number;
  /** Feet, up to 20″. */
  height: number;
  finish: Finish;
  fuel: "wood" | "gas" | null;
  x: number;
  z: number;
  rot: 0 | 90 | 180 | 270;
};
export type BbqDesign = {
  islands: Island[];
  firepits: Firepit[];
  counterStyle: string | null;
  counterColor: string | null;
  /** Tile on the fire pits' cap (from the countertop colors). Empty = same as the island countertop. */
  capColor: string | null;
  stuccoColor: string | null;
  /** Smooth (Freestyle) or textured (Sandblast) stucco. */
  stuccoTexture: StuccoTexture | null;
  stoneColor: string | null;
  items: Placed[];
  /** Grill gas: the Lion grills come in propane or natural gas. null = not picked yet (only asked when there's a grill or gas fire pit). */
  gas: "propane" | "natural" | null;
  /** Run a gas line (price book "Gas line"). */
  gasLine: boolean;
  notes: string;
};

export const newIsland = (i = 0): Island => ({ length: i === 0 ? null : 6, shape: "straight", legLength: 8, legSide: "right", faces: {}, bar: false, barLeg: false,
  x: 0, z: i === 0 ? 0 : 7 * i, rot: i === 0 ? 0 : 180 });
export const newFirepit = (i = 0, hasIsland = true): Firepit => ({ style: null, length: 4, width: 4, height: PIT_HEIGHT.std, finish: "stucco", fuel: null,
  x: hasIsland ? 4 + i * 7 : i * 7, z: hasIsland ? 12 : 0, rot: 0 });
/** How far forward (toward the cook side, +z) the design reaches, in yard feet. New islands and fire pits go in front of it. */
export function frontEdge(d: Pick<BbqDesign, "islands" | "firepits">) {
  let z = -Infinity;
  for (const i of d.islands) for (const e of islandOutline(i)) z = Math.max(z, toYard(i, e.a).z);
  for (const p of d.firepits) z = Math.max(z, p.z + Math.max(p.length, p.width) / 2);
  return Number.isFinite(z) ? z : null;
}
export type StuccoTexture = "smooth" | "textured";
/** Countertop, stucco and stone picks. The design's own fields are island 1's (and the fire pits'); later islands can have their own. */
export type IslandLook = { counterStyle: string | null; counterColor: string | null; stuccoColor: string | null; stuccoTexture: StuccoTexture | null; stoneColor: string | null };
export const LOOK_KEYS: (keyof IslandLook)[] = ["counterStyle", "counterColor", "stuccoColor", "stuccoTexture", "stoneColor"];
const baseLook = (d: BbqDesign): IslandLook => ({ counterStyle: d.counterStyle, counterColor: d.counterColor, stuccoColor: d.stuccoColor, stuccoTexture: d.stuccoTexture, stoneColor: d.stoneColor });
/** The picks that apply to island n: its own when it has them, else island 1's. */
export const islandLook = (d: BbqDesign, n: number): IslandLook => { const own = n > 0 ? d.islands[n]?.look : null; return own ? { ...own } : baseLook(d); };
export const hasOwnLook = (d: BbqDesign) => d.islands.some((i, n) => n > 0 && !!i.look);
export const STUCCO_TEXTURES: { key: StuccoTexture; label: string; img: string }[] = [
  { key: "smooth", label: "Smooth (Freestyle)", img: "/bbq/stucco/freestyle.webp" },
  { key: "textured", label: "Textured (Sandblast)", img: "/bbq/stucco/sandblast.webp" },
];
export const stuccoTextureLabel = (k: StuccoTexture | null) => STUCCO_TEXTURES.find((t) => t.key === k)?.label ?? null;
export const EMPTY_BBQ: BbqDesign = { islands: [newIsland(0)], firepits: [], counterStyle: null, counterColor: null, capColor: null, stuccoColor: null, stuccoTexture: null, stoneColor: null,
  items: [], gas: null, gasLine: false, notes: "" };
export const EMPTY_FIREPIT: BbqDesign = { ...EMPTY_BBQ, islands: [], firepits: [newFirepit(0, false)] };

export const islandLength = (i: Island) => i.length ?? PREVIEW_LENGTH;
export const legLength = (i: Island) => Math.max(LIMITS.minLeg, Math.min(LIMITS.maxLeg, i.legLength));

// ───────────── Shape of an island ─────────────
/*
 * Island coordinates (feet): x along the main run (left to right seen from the cook side), z toward the cook side.
 * The main run is centered on 0,0: x from -L/2 to L/2, z from -1.5 (back) to +1.5 (front, where the cook stands).
 * An L's leg comes forward (toward the cook) from one end, so the cook stands in the inside corner.
 */
export type Pt = { x: number; z: number };
export type Edge = { key: FaceKey; label: string; a: Pt; b: Pt; len: number; out: Pt };
const outward = (a: Pt, b: Pt): Pt => { const dx = b.x - a.x, dz = b.z - a.z, l = Math.hypot(dx, dz) || 1; return { x: dz / l, z: -dx / l }; };

/** The island's outline, one edge per side, each with its outward direction (`out`). */
export function islandOutline(i: Island): Edge[] {
  const L = islandLength(i), h = DEPTH / 2;
  let pts: { p: Pt; key: FaceKey; label: string }[];
  if (i.shape !== "L") {
    pts = [{ p: { x: -L / 2, z: h }, key: "front", label: "Front (cook side)" }, { p: { x: L / 2, z: h }, key: "right", label: "Right end" },
      { p: { x: L / 2, z: -h }, key: "back", label: "Back" }, { p: { x: -L / 2, z: -h }, key: "left", label: "Left end" }];
  } else {
    const G = legLength(i), far = G - h; // leg's front end
    // Built for a right-hand leg, then mirrored for a left one.
    const right = [
      { p: { x: -L / 2, z: h }, key: "front" as FaceKey, label: "Front (cook side)" },
      { p: { x: L / 2 - DEPTH, z: h }, key: "legInner" as FaceKey, label: "Leg, inside" },
      { p: { x: L / 2 - DEPTH, z: far }, key: "legEnd" as FaceKey, label: "Leg end" },
      { p: { x: L / 2, z: far }, key: "right" as FaceKey, label: "Right side (outside of the L)" },
      { p: { x: L / 2, z: -h }, key: "back" as FaceKey, label: "Back" },
      { p: { x: -L / 2, z: -h }, key: "left" as FaceKey, label: "Left end" },
    ];
    // A left-hand leg is the mirror image (edges keep their order; `out` is worked out below either way).
    pts = i.legSide === "right" ? right : right.map((v) => ({ p: { x: -v.p.x, z: v.p.z },
      key: v.key === "right" ? "left" : v.key === "left" ? "right" : v.key,
      label: v.key === "right" ? "Left side (outside of the L)" : v.key === "left" ? "Right end" : v.label }));
  }
  return pts.map((v, k) => {
    const a = v.p, b = pts[(k + 1) % pts.length].p;
    return { key: v.key, label: v.label, a, b, len: Math.hypot(b.x - a.x, b.z - a.z), out: outward(a, b) };
  }).map((e) => ({ ...e, out: fixOut(e, pts.map((v) => v.p)) }));
}
/** Make sure `out` points away from the island (test a point just outside the edge's middle). */
function fixOut(e: { a: Pt; b: Pt; out: Pt }, poly: Pt[]): Pt {
  const mid = { x: (e.a.x + e.b.x) / 2 + e.out.x * 0.05, z: (e.a.z + e.b.z) / 2 + e.out.z * 0.05 };
  return inside(mid, poly) ? { x: -e.out.x, z: -e.out.z } : e.out;
}
export function inside(p: Pt, poly: Pt[]) {
  let c = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const a = poly[i], b = poly[j];
    if ((a.z > p.z) !== (b.z > p.z) && p.x < ((b.x - a.x) * (p.z - a.z)) / (b.z - a.z) + a.x) c = !c;
  }
  return c;
}
export const faceKeys = (i: Island): FaceKey[] => islandOutline(i).map((e) => e.key);
export const faceFinish = (i: Island, k: FaceKey): Finish => i.faces[k] ?? "stucco";
/** The side the bar goes on for the leg (the outside of the L). */
export const legOuterKey = (i: Island): FaceKey => (i.legSide === "left" ? "left" : "right");

/** A run accessories sit along: start point, direction along, and the cook-side normal (island coordinates). */
export type RunInfo = { run: Run; start: Pt; dir: Pt; normal: Pt; length: number; label: string };
export function islandRuns(i: Island): RunInfo[] {
  const L = islandLength(i), h = DEPTH / 2;
  const cook: RunInfo[] = i.shape !== "L" ? [{ run: "main", start: { x: -L / 2, z: h }, dir: { x: 1, z: 0 }, normal: { x: 0, z: 1 }, length: L, label: "Front (cook side)" }] : (() => {
    const G = legLength(i), right = i.legSide === "right";
    return [
      { run: "main", start: { x: right ? -L / 2 : -L / 2 + DEPTH, z: h }, dir: { x: 1, z: 0 }, normal: { x: 0, z: 1 }, length: L - DEPTH, label: "Front (cook side)" },
      { run: "leg", start: { x: right ? L / 2 - DEPTH : -L / 2 + DEPTH, z: h }, dir: { x: 0, z: 1 }, normal: { x: right ? -1 : 1, z: 0 }, length: G - DEPTH, label: "Leg, inside" },
    ] as RunInfo[];
  })();
  // Every other side, measured from its left end as you stand outside facing it.
  const others = islandOutline(i).filter((e) => e.key !== "front" && e.key !== "legInner").map((e): RunInfo => {
    const dir = { x: e.out.z, z: -e.out.x };
    const fwd = (e.b.x - e.a.x) * dir.x + (e.b.z - e.a.z) * dir.z > 0;
    return { run: e.key as Run, start: fwd ? e.a : e.b, dir, normal: e.out, length: e.len, label: e.label };
  });
  return [...cook, ...others];
}
/** The sides with a raised bar: nothing goes on the countertop there. */
export const barRuns = (i: Island): Run[] => [...(i.bar ? ["back" as Run] : []), ...(i.shape === "L" && i.barLeg ? [legOuterKey(i) as Run] : [])];
/** An item's footprint in island coordinates (axis-aligned box): countertop items reach 1.9 ft in, doors and drawers 1.25 ft. */
function footprint(R: RunInfo, at: number, w: number, mount: Accessory["mount"]) {
  const deep = mount === "top" ? 1.9 : 1.25;
  const pts = [[at - w / 2, 0], [at + w / 2, 0], [at - w / 2, deep], [at + w / 2, deep]].map(([s, d]) => ({ x: R.start.x + R.dir.x * s - R.normal.x * d, z: R.start.z + R.dir.z * s - R.normal.z * d }));
  return { x0: Math.min(...pts.map((p) => p.x)), x1: Math.max(...pts.map((p) => p.x)), z0: Math.min(...pts.map((p) => p.z)), z1: Math.max(...pts.map((p) => p.z)) };
}
const boxHit = (a: ReturnType<typeof footprint>, b: ReturnType<typeof footprint>) => a.x0 < b.x1 - 0.01 && b.x0 < a.x1 - 0.01 && a.z0 < b.z1 - 0.01 && b.z0 < a.z1 - 0.01;
/** "back side", "leg of the L"… for the lists and drawings. */
export function runWords(i: Island, r: Run) {
  if (r === "main") return "front";
  if (r === "leg") return "leg of the L";
  const e = islandOutline(i).find((x) => x.key === r);
  return (e?.label ?? r).replace(/ \(.*\)$/, "").toLowerCase().replace(/^back$/, "back side");
}
/** Where a run's measurements start. */
export const runStart = (i: Island, r: Run) => (r === "leg" || (r === "main" && i.shape === "L" && i.legSide === "left") ? "the inside corner" : "its left end");
export const runOf = (i: Island, r: Run) => islandRuns(i).find((x) => x.run === r) ?? islandRuns(i)[0];

/** Island coordinates → yard coordinates (and back). Rotation turns the island around its own center. */
export function toYard(i: Pick<Island, "x" | "z" | "rot">, p: Pt): Pt {
  const r = (i.rot * Math.PI) / 180, c = Math.cos(r), s = Math.sin(r);
  return { x: i.x + p.x * c + p.z * s, z: i.z - p.x * s + p.z * c };
}
export function fromYard(i: Pick<Island, "x" | "z" | "rot">, p: Pt): Pt {
  const r = (i.rot * Math.PI) / 180, c = Math.cos(r), s = Math.sin(r), dx = p.x - i.x, dz = p.z - i.z;
  return { x: dx * c - dz * s, z: dx * s + dz * c };
}

// ───────────── Price book accessories ─────────────
export type AccessoryKind = "grill" | "burner" | "griddle" | "blackstone" | "sink" | "ice" | "fridge" | "door" | "double" | "doorDrawer" | "drawers" | "trash" | "extra";
/** A BBQ Kitchen price book item as the designer sees it (sizes in feet). */
export type Accessory = { id: string; name: string; description: string | null; price: number; cost: number; kind: AccessoryKind; mount: "top" | "front" | "none"; w: number; h: number; hasImage: boolean;
  /** Part of the builder itself, not a price book item: drawn and listed for the crew, never priced or put on the quote. */
  builtIn?: boolean };

/**
 * Built-in Blackstone griddle (David 2026-12-06): Ryze doesn't sell it (the homeowner buys it), but reps need to show it
 * and the crew needs the 36″ countertop cutout with the front panel notch. It's a shape only: no price, no quote line.
 */
export const BLACKSTONE_ID = "builtin-blackstone";
export const BLACKSTONE: Accessory = {
  id: BLACKSTONE_ID, name: "Blackstone griddle (36″ cutout)", price: 0, cost: 0, hasImage: false, builtIn: true,
  description: "Built-in Blackstone griddle, supplied by the homeowner. 36″ wide countertop cutout with a notch dropped below the countertop for its front control panel.",
  kind: "blackstone", mount: "top", w: 3, h: 0.75,
};
/** Blackstone front panel notch (feet): how far it drops below the countertop, and how wide it is. */
export const BLACKSTONE_NOTCH = { drop: 0.75, w: 2.75 };

/** Is this price book item an outdoor kitchen product? (BBQ Kitchen items, or anything in a BBQ / outdoor kitchen section.) */
export const isKitchenProduct = (p: { name: string; section?: string | null }) => /\bbbq\b|outdoor kitchen|\bgrill\b/i.test(`${p.section ?? ""} ${p.name}`);
/** The island itself, a fire pit or a TV wall aren't things you put on the island. */
export const isIslandBase = (name: string) => /\bisland\b/i.test(name) && !/\bdoors?\b|drawer|\bgrill|\bsink|fridge/i.test(name);
export const isFirepitKit = (name: string) => /fire ?pit/i.test(name);

/** Works out what an item is and how big from its name (e.g. "20x14 Single Access Door", "Lion L75000 32\" Grill", "25-Inch Double Access Door"). */
export function accessoryShape(name: string): Pick<Accessory, "kind" | "mount" | "w" | "h"> {
  const n = name.replace(/^bbq kitchen-\s*/i, "");
  const wh = n.match(/(\d+(?:\.\d+)?)\s*[x×]\s*(\d+(?:\.\d+)?)/i);
  const inch = n.match(/(\d+(?:\.\d+)?)\s*(?:-|\s)?(?:inch|in\b|″|")/i);
  const W = (fallback: number) => (wh ? Number(wh[1]) : inch ? Number(inch[1]) : fallback) / 12;
  const H = (fallback: number) => (wh ? Number(wh[2]) : fallback) / 12;
  if (/side burner|power burner|double burner/i.test(n)) return { kind: "burner", mount: "top", w: W(14), h: 0.4 };
  if (/blackstone/i.test(n)) return { kind: "blackstone", mount: "top", w: W(36), h: 0.75 };
  if (/griddle|flat ?top|teppan/i.test(n)) return { kind: "griddle", mount: "top", w: W(30), h: 0.6 };
  // Grills first (a "grill with cover" is still a grill); Lion model numbers like L75000 count too.
  if (/grill|smoker|kamado|\bL\d{5}\b/i.test(n) && !/^\s*(grill )?cover\b|\bcover only\b/i.test(n)) return { kind: "grill", mount: "top", w: W(32), h: 0.85 };
  if (/\btv\b|feature wall|\bcover\b|permit|gas line/i.test(n)) return { kind: "extra", mount: "none", w: 0, h: 0 };
  if (/sink/i.test(n)) return { kind: "sink", mount: "top", w: W(18), h: 0.6 };
  if (/ice|cooler|bev/i.test(n)) return { kind: "ice", mount: "top", w: W(20), h: 0.6 };
  if (/fridge|refrigerator/i.test(n)) return { kind: "fridge", mount: "front", w: W(24), h: 32 / 12 };
  if (/trash|propane|tank/i.test(n)) return { kind: "trash", mount: "front", w: (wh ? Number(wh[1]) : 17) / 12, h: (wh ? Number(wh[2]) : 24) / 12 };
  if (/\bdoors?\b/i.test(n) && /drawer/i.test(n)) return { kind: "doorDrawer", mount: "front", w: W(32), h: 19 / 12 };
  if (/drawer/i.test(n)) return { kind: "drawers", mount: "front", w: W(17), h: H(21) };
  if (/double/i.test(n) && /\bdoors?\b/i.test(n)) return { kind: "double", mount: "front", w: W(32), h: H(19) };
  if (/\bdoors?\b/i.test(n)) return { kind: "door", mount: "front", w: W(20), h: H(14) };
  return { kind: "extra", mount: "none", w: 0, h: 0 };
}
/** What each kind of item is, for picking it by hand in Settings (when the name doesn't say). Sizes in inches. */
export const KIND_INFO: Record<AccessoryKind, { label: string; mount: Accessory["mount"]; w: number; h: number }> = {
  grill: { label: "Grill", mount: "top", w: 32, h: 10.2 },
  burner: { label: "Side burner", mount: "top", w: 14, h: 4.8 },
  griddle: { label: "Griddle", mount: "top", w: 30, h: 7.2 },
  blackstone: { label: "Blackstone griddle (front panel notch)", mount: "top", w: 36, h: 9 },
  sink: { label: "Sink", mount: "top", w: 18, h: 7.2 },
  ice: { label: "Ice chest / cooler", mount: "top", w: 20, h: 7.2 },
  fridge: { label: "Fridge", mount: "front", w: 24, h: 32 },
  door: { label: "Single access door", mount: "front", w: 20, h: 14 },
  double: { label: "Double access door", mount: "front", w: 32, h: 19 },
  doorDrawer: { label: "Door & drawers combo", mount: "front", w: 32, h: 19 },
  drawers: { label: "Drawers", mount: "front", w: 17, h: 21 },
  trash: { label: "Trash / propane pull-out", mount: "front", w: 17, h: 24 },
  extra: { label: "Add-on (not drawn in 3D)", mount: "none", w: 0, h: 0 },
};
export type KindOverride = { kind: AccessoryKind; w?: number; h?: number };
/** Settings > BBQ island designer: per-item type (and width in inches) set by hand. JSON {productId: {kind, w}}. */
export function parseKindOverrides(v: unknown): Record<string, KindOverride> {
  try {
    const o = JSON.parse(String(v || "{}")) as Record<string, KindOverride>;
    return Object.fromEntries(Object.entries(o).filter(([, x]) => x && x.kind in KIND_INFO));
  } catch { return {}; }
}
/** The shape from the name, unless it was set by hand. */
export function itemShape(name: string, o?: KindOverride): Pick<Accessory, "kind" | "mount" | "w" | "h"> {
  const auto = accessoryShape(name);
  if (!o) return auto;
  const k = KIND_INFO[o.kind];
  if (k.mount === "none") return { kind: o.kind, mount: "none", w: 0, h: 0 };
  const w = (o.w && o.w > 0 ? o.w : auto.kind === o.kind && auto.w ? auto.w * 12 : k.w) / 12;
  const h = o.h && o.h > 0 ? o.h / 12 : auto.kind === o.kind ? auto.h : k.h / 12;
  return { kind: o.kind, mount: k.mount, w, h };
}
/**
 * Where a front item (door, drawers…) sits, in feet from the ground: its top is just under the countertop, or under the
 * grill's body when a grill sits above it. Used by the 3D model and the builder drawing.
 */
export function frontSpan(d: BbqDesign, acc: Map<string, Accessory>, p: Placed): { bottom: number; top: number } {
  const a = acc.get(p.productId)!;
  const grillAbove = d.items.some((q) => { const b = acc.get(q.productId); return q.island === p.island && b?.mount === "top" && q.run === p.run && Math.abs(q.at - p.at) < (a.w + b.w) / 2; });
  const highest = COUNTER_H - TOP_T - (grillAbove ? 0.85 + 0.12 : 0.28);
  const h = Math.max(0.6, Math.min(a.h, highest - 0.25));
  const top = highest - Math.min(Math.max(0, p.drop ?? 0), maxDrop(highest, h));
  return { bottom: top - h, top };
}
/** The lowest a front item can go: its bottom 1″ off the ground. */
const maxDrop = (highest: number, h: number) => Math.max(0, highest - h - 1 / 12);
/** How far a front item can still go down (feet), for the ▼ button. */
export function dropRoom(d: BbqDesign, acc: Map<string, Accessory>, p: Placed) {
  const s = frontSpan(d, acc, { ...p, drop: 0 });
  return Math.max(0, maxDrop(s.top, s.top - s.bottom) - (p.drop ?? 0));
}
/** Two front items one above the other don't clash. */
const stacked = (d: BbqDesign, acc: Map<string, Accessory>, p: Placed, q: Placed) => {
  const a = frontSpan(d, acc, p), b = frontSpan(d, acc, q);
  return a.top <= b.bottom + 0.01 || b.top <= a.bottom + 0.01;
};
export const shortName = (name: string) => name.replace(/^bbq kitchen-\s*/i, "").trim();

// ───────────── Placing items ─────────────
const SNAP = 0.25; // 3″
/**
 * The closest spot to `want` (center, feet along the run) where an item `w` wide fits on this run without overlapping
 * the other items mounted the same way. null = no room.
 */
export function fitAt(design: BbqDesign, acc: Map<string, Accessory>, island: number, run: Run, w: number, mount: Accessory["mount"], want: number, skip?: string): number | null {
  const me = skip ? design.items.find((p) => p.uid === skip) : undefined;
  const isl = design.islands[island]; if (!isl) return null;
  const R = islandRuns(isl).find((r) => r.run === run); if (!R) return null;
  if (mount === "top" && barRuns(isl).includes(run)) return null;
  const lo = w / 2, hi = R.length - w / 2;
  if (hi < lo) return null;
  // Same-kind items anywhere on this island (a grill on the back can't overlap one on the front).
  const others = design.items.filter((p) => p.uid !== skip && p.island === island).map((p) => ({ p, a: acc.get(p.productId), R: islandRuns(isl).find((r) => r.run === p.run) }))
    .filter((o): o is { p: Placed; a: Accessory; R: RunInfo } => !!o.a && !!o.R && o.a.mount === mount);
  const boxes = others.map((o) => ({ o, b: footprint(o.R, o.p.at, o.a.w, mount) }));
  // A front item moved down can slide under another one (checked with it at the new spot).
  const clear = (x: number, o: { p: Placed }) => mount === "front" && !!me && me.drop ? stacked(design, acc, { ...me, island, run, at: x }, o.p) : false;
  const ok = (x: number) => x >= lo - 1e-6 && x <= hi + 1e-6 && boxes.every(({ o, b }) => !boxHit(footprint(R, x, w, mount), b) || clear(x, o));
  const snap = (x: number) => Math.round(x / SNAP) * SNAP;
  const steps = Array.from({ length: Math.floor((hi - lo) / SNAP) + 1 }, (_, k) => lo + k * SNAP);
  const cands = [snap(Math.min(hi, Math.max(lo, want))), lo, hi, ...steps, ...others.filter((o) => o.p.run === run).flatMap((o) => [o.p.at - (o.a.w + w) / 2, o.p.at + (o.a.w + w) / 2])];
  const good = cands.map((x) => Math.min(hi, Math.max(lo, x))).filter(ok).sort((a, b) => Math.abs(a - want) - Math.abs(b - want));
  return good.length ? Math.round(good[0] * 1000) / 1000 : null;
}
/** After an island changes size or shape: its counter items keep their spots where they still fit, else move to the first
 *  side with room (the builder and a footprint resized on the site drawing both use this). */
export function refitIslandItems(x: BbqDesign, acc: Map<string, Accessory>, n: number): BbqDesign {
  let out = x;
  for (const p of x.items.filter((q) => q.island === n)) {
    const a = acc.get(p.productId); if (!a || a.mount === "none") continue;
    const i = out.islands[n];
    const sides = islandRuns(i).map((r) => r.run);
    let run: Run = sides.includes(p.run) ? p.run : "main";
    let at = fitAt(out, acc, n, run, a.w, a.mount, p.at, p.uid);
    for (const other of sides) {
      if (at !== null) break;
      const at2 = fitAt(out, acc, n, other, a.w, a.mount, 0, p.uid);
      if (at2 !== null) { run = other; at = at2; }
    }
    out = { ...out, items: out.items.map((q) => (q.uid === p.uid ? { ...q, run, at: at ?? q.at } : q)) };
  }
  return out;
}
/** Items that no longer fit where they are (island got shorter, overlap): for the checklist. */
export function itemProblems(design: BbqDesign, acc: Map<string, Accessory>) {
  const bad: string[] = [];
  for (const p of design.items) {
    const a = acc.get(p.productId), isl = design.islands[p.island];
    if (!a || !isl) { bad.push(p.uid); continue; }
    if (a.mount === "none") continue;
    const runs = islandRuns(isl), R = runs.find((r) => r.run === p.run);
    if (!R || p.at - a.w / 2 < -0.01 || p.at + a.w / 2 > R.length + 0.01 || (a.mount === "top" && barRuns(isl).includes(p.run))) { bad.push(p.uid); continue; }
    const mine = footprint(R, p.at, a.w, a.mount);
    if (design.items.some((q) => {
      const b = acc.get(q.productId), QR = runs.find((r) => r.run === q.run);
      return q.uid !== p.uid && q.island === p.island && !!b && !!QR && b.mount === a.mount && boxHit(mine, footprint(QR, q.at, b.w, b.mount)) && !(a.mount === "front" && stacked(design, acc, p, q));
    })) bad.push(p.uid);
  }
  return bad;
}

// ───────────── Cleaning what was saved ─────────────
const rotOf = (v: unknown): Island["rot"] => ([0, 90, 180, 270].includes(Number(v)) ? Number(v) : 0) as Island["rot"];
const clamp = (v: unknown, lo: number, hi: number, d: number) => { const n = Number(v); return Number.isFinite(n) ? Math.min(hi, Math.max(lo, n)) : d; };
const FACE_KEYS: FaceKey[] = ["front", "back", "left", "right", "legInner", "legEnd"];
export function cleanBbq(raw: unknown): BbqDesign {
  const r = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  const str = (v: unknown) => (typeof v === "string" && v.trim() ? v.trim().slice(0, 80) : null);
  const islands: Island[] = (Array.isArray(r.islands) ? r.islands : []).slice(0, LIMITS.maxIslands).map((v, n): Island => {
    const o = (v ?? {}) as Record<string, unknown>;
    const faces: Island["faces"] = {};
    const f = (o.faces ?? {}) as Record<string, unknown>;
    for (const k of FACE_KEYS) if (f[k] === "stucco" || f[k] === "stone") faces[k] = f[k] as Finish;
    const len = o.length === null || o.length === undefined || o.length === "" ? null : Math.round(clamp(o.length, LIMITS.minLength, LIMITS.maxLength, PREVIEW_LENGTH));
    const shape = o.shape === "L" ? "L" : "straight";
    const lk = o.look && typeof o.look === "object" ? (o.look as Record<string, unknown>) : null;
    const look: IslandLook | null = lk ? { counterStyle: str(lk.counterStyle), counterColor: str(lk.counterColor), stuccoColor: str(lk.stuccoColor),
      stuccoTexture: lk.stuccoTexture === "smooth" || lk.stuccoTexture === "textured" ? lk.stuccoTexture : null, stoneColor: str(lk.stoneColor) } : null;
    return { look: n > 0 ? look : null, length: len, shape, legLength: Math.round(clamp(o.legLength, LIMITS.minLeg, LIMITS.maxLeg, 8)), legSide: o.legSide === "left" ? "left" : "right", faces,
      bar: !!o.bar, barLeg: shape === "L" && !!o.barLeg, x: Math.round(clamp(o.x, -LIMITS.yard, LIMITS.yard, 0) * 2) / 2, z: Math.round(clamp(o.z, -LIMITS.yard, LIMITS.yard, 0) * 2) / 2, rot: rotOf(o.rot) };
  });
  const firepits: Firepit[] = (Array.isArray(r.firepits) ? r.firepits : []).slice(0, LIMITS.maxFirepits).map((v): Firepit => {
    const o = (v ?? {}) as Record<string, unknown>;
    const style = o.style === "square" || o.style === "rect" ? o.style : null;
    const length = Math.round(clamp(o.length, 3, 12, 4)), width = style === "square" ? length : Math.round(clamp(o.width, 3, 12, 4));
    const height = Math.round(clamp(o.height, PIT_HEIGHT.min, PIT_HEIGHT.max, PIT_HEIGHT.std) * 12) / 12;
    return { style, length, width, height, finish: o.finish === "stone" ? "stone" : "stucco",
      fuel: o.fuel === "wood" || o.fuel === "gas" ? o.fuel : null, x: Math.round(clamp(o.x, -LIMITS.yard, LIMITS.yard, 0) * 2) / 2, z: Math.round(clamp(o.z, -LIMITS.yard, LIMITS.yard, 0) * 2) / 2, rot: rotOf(o.rot) };
  });
  const items: Placed[] = (Array.isArray(r.items) ? r.items : []).slice(0, LIMITS.maxItems).map((v) => (v ?? {}) as Record<string, unknown>)
    .filter((o) => typeof o.productId === "string" && Number.isInteger(Number(o.island)) && Number(o.island) >= 0 && Number(o.island) < islands.length)
    .map((o, k) => ({ uid: typeof o.uid === "string" && o.uid ? o.uid.slice(0, 40) : `i${k}`, productId: String(o.productId).slice(0, 60), island: Number(o.island),
      run: (islandRuns(islands[Number(o.island)]).some((r) => r.run === o.run) ? o.run : "main") as Run, at: clamp(o.at, 0, LIMITS.maxLength, 1),
      ...(Number(o.drop) > 0 ? { drop: Math.round(clamp(o.drop, 0, COUNTER_H, 0) * 12) / 12 } : {}) }));
  return {
    islands, firepits, items,
    counterStyle: str(r.counterStyle), counterColor: str(r.counterColor), capColor: str(r.capColor), stuccoColor: str(r.stuccoColor), stuccoTexture: r.stuccoTexture === "smooth" || r.stuccoTexture === "textured" ? r.stuccoTexture : null, stoneColor: str(r.stoneColor),
    gas: r.gas === "propane" || r.gas === "natural" ? r.gas : null, gasLine: !!r.gasLine,
    notes: typeof r.notes === "string" ? r.notes.slice(0, 1000) : "",
  };
}

export function ft(n: number) { const whole = Math.floor(n + 1e-9); const inch = Math.round((n - whole) * 12); return inch === 12 ? `${whole + 1}′` : inch ? `${whole}′ ${inch}″` : `${whole}′`; }

// ───────────── Measurements ─────────────
/** Countertop length along the islands' cook side: straight = length, L = both legs' outside lengths minus the shared 3 ft corner. */
export const linearFeet = (i: Island) => (i.shape === "L" ? islandLength(i) + legLength(i) - DEPTH : islandLength(i));
export const islandUses = (i: Island, f: Finish) => faceKeys(i).some((k) => faceFinish(i, k) === f);
/** Island 1, the islands without their own picks, and the fire pits share the design's colors. */
const usesFinish = (d: BbqDesign, f: Finish) => d.islands.some((i, n) => (n === 0 || !i.look) && islandUses(i, f)) || d.firepits.some((p) => p.style && p.finish === f);
export const usesStucco = (d: BbqDesign) => usesFinish(d, "stucco");
export const usesStone = (d: BbqDesign) => usesFinish(d, "stone");
const barOn = (i: Island, k: FaceKey) => (k === "back" && i.bar) || (i.shape === "L" && i.barLeg && k === legOuterKey(i));
/** Height of a side's facing: counter height, or bar height where there's a bar. */
export const faceHeight = (i: Island, k: FaceKey) => (barOn(i, k) ? BAR_H : COUNTER_H);
/** Sq ft of stacked stone on the islands (side length × height; the raised bar's inside face counts too). */
export function stoneArea(d: BbqDesign) {
  let a = 0;
  for (const i of d.islands) for (const e of islandOutline(i)) if (faceFinish(i, e.key) === "stone") a += e.len * faceHeight(i, e.key) + (barOn(i, e.key) ? e.len * (BAR_H - COUNTER_H) : 0);
  for (const p of d.firepits) if (p.style && p.finish === "stone") a += pitPerimeter(p) * p.height;
  return Math.round(a * 10) / 10;
}
export const barFeet = (i: Island) => (i.bar ? islandLength(i) : 0) + (i.shape === "L" && i.barLeg ? legLength(i) : 0);
/** Fire pit footprint (feet): w side to side, d front to back. */
export const pitFoot = (p: Firepit) => ({ w: p.length, d: p.style === "square" ? p.length : p.width });
export const pitPerimeter = (p: Firepit) => { const f = pitFoot(p); return 2 * (f.w + f.d); };
/** Linear feet a fire pit is charged for (price and cost): one side only, the longest (David 2026-12-14: a 4×4 pit = 4 lin ft). */
export const pitPricedFeet = (p: Firepit) => { const f = pitFoot(p); return Math.max(f.w, f.d); };
export const pitSizeWords = (p: Firepit) => { const f = pitFoot(p); return `${ft(f.w)} × ${ft(f.d)}, ${Math.round(p.height * 12)}″ tall`; };
export const FIREPIT_LABEL: Record<FirepitStyle, string> = { square: "Square fire pit", rect: "Rectangle fire pit" };

// ───────────── Choices (Settings > BBQ island designer) ─────────────
export type BbqChoices = { counterStyles: string[]; counterColors: ColorChoice[]; stuccoColors: ColorChoice[]; stoneColors: ColorChoice[] };
export const colorHex = (list: ColorChoice[], name: string | null, fallback: string) => list.find((c) => c.name === name)?.hex ?? fallback;
export type BbqPalette = IslandPalette & { /** Each island's own colors (same as the rest unless it has its own picks). */ islands: IslandPalette[] };
export type IslandPalette = { counter: string; /** Photo of the countertop, used as the 3D texture. */ counterImg: string | null; counterName: string; counterStyle: string; stucco: string; stuccoImg: string | null; stone: string; /** Photo of the stacked stone, used as the 3D texture. */ stoneImg: string | null; /** Fire pit cap tile. */ cap: string; capImg: string | null; capName: string };
const lookPalette = (l: IslandLook, d: BbqDesign, c: BbqChoices): IslandPalette => ({
  counter: colorHex(c.counterColors, l.counterColor, "#d9d7d2"), counterImg: c.counterColors.find((x) => x.name === l.counterColor)?.img ?? null, counterName: l.counterColor ?? "", counterStyle: l.counterStyle ?? "",
  stucco: colorHex(c.stuccoColors, l.stuccoColor, "#d8cbb6"), stuccoImg: STUCCO_TEXTURES.find((t) => t.key === l.stuccoTexture)?.img ?? null, stone: colorHex(c.stoneColors, l.stoneColor, "#9a8f80"), stoneImg: c.stoneColors.find((x) => x.name === l.stoneColor)?.img ?? null,
  cap: colorHex(c.counterColors, pitCap(d), "#d9d7d2"), capImg: c.counterColors.find((x) => x.name === pitCap(d))?.img ?? null, capName: pitCap(d) ?? "",
});
export const bbqPalette = (d: BbqDesign, c: BbqChoices): BbqPalette => ({ ...lookPalette(baseLook(d), d, c), islands: d.islands.map((_, n) => lookPalette(islandLook(d, n), d, c)) });
/** The fire pit cap tile: its own pick, else the island countertop's. */
export const pitCap = (d: BbqDesign) => d.capColor ?? d.counterColor;

// ───────────── Checklist ─────────────
export type CheckItem = { key: string; label: string; done: boolean; value?: string };
export function bbqChecklist(d: BbqDesign | null, acc?: Map<string, Accessory>): CheckItem[] {
  const x = d ?? EMPTY_BBQ;
  const items: CheckItem[] = [];
  items.push({ key: "any", label: "An island or a fire pit", done: x.islands.length + x.firepits.length > 0 });
  x.islands.forEach((i, n) => {
    const name = x.islands.length > 1 ? `Island ${n + 1}` : "Island";
    items.push({ key: `len${n}`, label: `${name} length`, done: i.length !== null, value: i.length !== null ? `${i.shape === "L" ? `L shape, ${ft(islandLength(i))} × ${ft(legLength(i))}` : `${ft(islandLength(i))} × 3′`}` : undefined });
  });
  if (x.islands.length) {
    items.push({ key: "counterStyle", label: "Countertop style", done: !!x.counterStyle, value: x.counterStyle ?? undefined });
    items.push({ key: "counterColor", label: "Countertop color", done: !!x.counterColor, value: x.counterColor ?? undefined });
  }
  if (x.firepits.length) items.push({ key: "capColor", label: "Fire pit cap tile", done: !!pitCap(x), value: pitCap(x) ?? undefined });
  if (usesStucco(x)) {
    items.push({ key: "stuccoTexture", label: "Stucco finish", done: !!x.stuccoTexture, value: stuccoTextureLabel(x.stuccoTexture) ?? undefined });
    items.push({ key: "stuccoColor", label: "Stucco color", done: !!x.stuccoColor, value: x.stuccoColor ?? undefined });
  }
  if (usesStone(x)) items.push({ key: "stoneColor", label: "Stacked stone color", done: !!x.stoneColor, value: x.stoneColor ?? undefined });
  x.islands.forEach((i, n) => {
    if (n === 0 || !i.look) return;
    const l = i.look;
    const need = [!!l.counterStyle, !!l.counterColor, ...(islandUses(i, "stucco") ? [!!l.stuccoTexture, !!l.stuccoColor] : []), ...(islandUses(i, "stone") ? [!!l.stoneColor] : [])];
    items.push({ key: `look${n}`, label: `Island ${n + 1} colors`, done: need.every(Boolean), value: lookWords(i, l) || undefined });
  });
  x.firepits.forEach((p, n) => {
    const name = x.firepits.length > 1 ? `Fire pit ${n + 1}` : "Fire pit";
    items.push({ key: `pit${n}`, label: `${name} shape and size`, done: !!p.style, value: p.style ? `${p.style === "square" ? "Square" : "Rectangle"}, ${pitSizeWords(p)}` : undefined });
    items.push({ key: `pitFuel${n}`, label: `${name} wood or gas`, done: !!p.fuel, value: p.fuel ? (p.fuel === "gas" ? "Gas" : "Wood burning") : undefined });
  });
  const hasGrill = acc ? x.items.some((p) => acc.get(p.productId)?.kind === "grill") : false;
  if (hasGrill || x.firepits.some((p) => p.fuel === "gas")) items.push({ key: "gas", label: "Propane or natural gas", done: !!x.gas, value: x.gas ? (x.gas === "natural" ? "Natural gas" : "Propane") : undefined });
  if (acc) { const bad = itemProblems(x, acc); if (bad.length) items.push({ key: "fit", label: "Every item fits on its island", done: false, value: `${bad.length} to fix` }); }
  return items;
}
export const bbqComplete = (d: BbqDesign | null, acc?: Map<string, Accessory>) => bbqChecklist(d, acc).every((i) => i.done);
export const bbqMissing = (d: BbqDesign | null, acc?: Map<string, Accessory>) => bbqChecklist(d, acc).filter((i) => !i.done).map((i) => i.label.toLowerCase());

/** An island's own picks in words: "Porcelain tile Onyx Noir countertop; Cotton 442 smooth stucco; Jura Slate stacked stone". */
export function lookWords(i: Island, l: IslandLook) {
  const counter = [l.counterStyle, l.counterColor].filter(Boolean).join(" ");
  const tex = l.stuccoTexture === "smooth" ? "smooth" : l.stuccoTexture === "textured" ? "textured" : "";
  return [counter ? `${counter} countertop` : null,
    islandUses(i, "stucco") && (l.stuccoColor || tex) ? `${[l.stuccoColor, tex].filter(Boolean).join(" ")} stucco` : null,
    islandUses(i, "stone") && l.stoneColor ? `${l.stoneColor} stacked stone` : null].filter(Boolean).join("; ");
}

/** Where each item sits, in words, for the crew. */
export function itemWords(d: BbqDesign, acc: Map<string, Accessory>) {
  return d.items.map((p) => {
    const a = acc.get(p.productId), isl = d.islands[p.island];
    if (!a || !isl) return null;
    const where = a.mount === "none" ? "" : `, ${runWords(isl, p.run)}${a.mount === "top" ? " countertop" : ""}, center ${ft(Math.round(p.at * 4) / 4)} from ${runStart(isl, p.run)}`;
    return { uid: p.uid, island: p.island, text: `${shortName(a.name)}${d.islands.length > 1 ? ` · island ${p.island + 1}` : ""}${where}` };
  }).filter((x): x is { uid: string; island: number; text: string } => !!x);
}

/** The design as label/value rows (proposal, crew). No prices. */
export function bbqRows(d: BbqDesign, acc: Map<string, Accessory>): { label: string; value: string }[] {
  const rows: { label: string; value: string }[] = [];
  d.islands.forEach((i, n) => {
    const name = d.islands.length > 1 ? `Island ${n + 1}` : "Island";
    const outline = islandOutline(i);
    const stone = outline.filter((e) => faceFinish(i, e.key) === "stone").map((e) => e.label.replace(/ \(.*\)$/, "").toLowerCase());
    rows.push({ label: name, value: `${i.shape === "L" ? `L shape, ${ft(islandLength(i))} × ${ft(legLength(i))} (leg on the ${i.legSide})` : `${ft(islandLength(i))} long × 3′ deep`}${i.bar || i.barLeg ? ", raised bar with seating" : ""}` });
    rows.push({ label: `${name} facing`, value: stone.length === 0 ? "Stucco all around" : stone.length === outline.length ? "Stacked stone all around" : `Stacked stone: ${stone.join(", ")}; stucco on the rest` });
  });
  d.islands.forEach((i, n) => { if (n > 0 && i.look) rows.push({ label: `Island ${n + 1} colors`, value: lookWords(i, i.look) || "Not picked yet" }); });
  const own = hasOwnLook(d);
  if (own) rows.push({ label: "Colors", value: `Island 1${d.islands.some((i, n) => n > 0 && !i.look) ? " and the islands without their own colors" : ""}${d.firepits.length ? " and the fire pits" : ""} use the picks below` });
  if (d.islands.length) rows.push({ label: "Countertop", value: [d.counterStyle, d.counterColor].filter(Boolean).join(" · ") || "Not picked yet" });
  if (d.firepits.length) rows.push({ label: "Fire pit cap", value: pitCap(d) ?? "Not picked yet" });
  if (usesStucco(d) && d.stuccoTexture) rows.push({ label: "Stucco finish", value: stuccoTextureLabel(d.stuccoTexture)! });
  if (usesStucco(d) && d.stuccoColor) rows.push({ label: "Stucco color", value: d.stuccoColor });
  if (usesStone(d) && d.stoneColor) rows.push({ label: "Stacked stone color", value: d.stoneColor });
  const counts = new Map<string, number>();
  for (const p of d.items) { const a = acc.get(p.productId); if (a) counts.set(shortName(a.name), (counts.get(shortName(a.name)) ?? 0) + 1); }
  if (counts.size) rows.push({ label: "Appliances & storage", value: [...counts].map(([n, c]) => (c > 1 ? `${c} × ${n}` : n)).join(", ") });
  if (d.gas) rows.push({ label: "Gas", value: d.gas === "natural" ? "Natural gas" : "Propane" });
  if (d.gasLine) rows.push({ label: "Gas line", value: "Included" });
  d.firepits.forEach((p, n) => {
    if (!p.style) return;
    const name = d.firepits.length > 1 ? `Fire pit ${n + 1}` : "Fire pit";
    rows.push({ label: name, value: `${p.style === "square" ? "Square" : "Rectangle"}, ${pitSizeWords(p)}, ${p.finish === "stone" ? "stacked stone" : "stucco"}${p.fuel ? `, ${p.fuel === "gas" ? "gas" : "wood burning"}` : ""}` });
  });
  return rows;
}

// ───────────── Defaults for Settings ─────────────
export const DEFAULT_BBQ_CHOICES = {
  counterStyles: "Porcelain tile\nGranite\nQuartz",
  counterColors: "Eclipse Night | #26201f | /bbq/counter/eclipse-night.webp\nOnyx Noir | #312a26 | /bbq/counter/onyx-noir.webp\nMilano Night | #1b181c | /bbq/counter/milano-night.webp\nLuxe Umber | #635651 | /bbq/counter/luxe-umber.webp\nCentennial Gray II | #b5acad | /bbq/counter/centennial-gray-ii.webp\nOdessa Beige | #dfd2c5 | /bbq/counter/odessa-beige.webp\nPhoenix Sand | #ede7de | /bbq/counter/phoenix-sand.webp\nHarmony White | #eeecec | /bbq/counter/harmony-white.webp\nAlto Bianco | #f5f5f5 | /bbq/counter/alto-bianco.webp\nAlaria | #e3e0de | /bbq/counter/alaria.webp",
  stuccoColors: "Match the house | #d9cbb4\nCotton 442 | #dcd4c5\nNatural White 103 | #d4cec3\nMoon Light 612 | #d1d2cf\nOyster 629 | #d2d9d4\nChina White 310 | #e1e0d7\nWhite Haze 628 | #d8dbd8\nDiamond Blue 582 | #d7d6d8\nLicorice 715 | #343536\nGranite Gray 634 | #616a70\nWinter Eve 617 | #747572\nAntique Gray 618 | #909191\nGull Gray 131 | #aaa9a0\nOvercast 613 | #b9b5b3\nDawn Gray 602 | #c9cec9\nSwiss Mocha 306 | #746862\nCoffee Bean 336 | #81675a\nBrown Derby 402 | #81684c\nStucco Brown 337 | #897566\nSpectrum Brown 142 | #8c7f70\nEarthware 394 | #baa88d",
  stoneColors: "Ravenna Beige | #c8b19b | /bbq/stone/ravenna-beige.webp\nSierra Sands | #998979 | /bbq/stone/sierra-sands.webp\nJura Slate | #907961 | /bbq/stone/jura-slate.webp\nMonterey Black | #4c4e52 | /bbq/stone/monterey-black.webp\nMidnight Eclipse | #959a9c | /bbq/stone/midnight-eclipse.webp",
};

// ───────────── Prices (Settings > BBQ island designer) ─────────────
/**
 * Prices (David, 2026-12-03): island $675 per linear foot at 3 ft deep with stucco (the price book's "Custom Outdoor Kitchen
 * Island" item, Ryze cost $350); stacked stone +$65 per sq ft of facing; bar seating backsplash +$20 per linear foot; fire
 * pits priced like the island per linear foot of one side (the longest; 2026-12-14). Accessories always use their own price book price and cost.
 */
export type BbqPrices = { islandPerFt: number; stonePerSqft: number; barPerFt: number; pitGas: number; gasLine: number; permit: number; delivery: number };
export const DEFAULT_BBQ_PRICES: BbqPrices = { islandPerFt: 675, stonePerSqft: 65, barPerFt: 20, pitGas: 0, gasLine: 2900, permit: 0, delivery: 600 };
export type BbqCosts = Omit<BbqPrices, "permit">;
export const DEFAULT_BBQ_COSTS: BbqCosts = { islandPerFt: 350, stonePerSqft: 0, barPerFt: 0, pitGas: 0, gasLine: 0, delivery: 0 };
export const BBQ_PRICE_LABELS: Record<keyof BbqPrices, [string, string]> = {
  islandPerFt: ["Island and fire pit, per linear foot", "Islands: 3 ft deep, stucco, countertop; L shapes count both legs (corner once). Fire pits: one side only (the longest), so a 4×4 pit is 4 ft."],
  stonePerSqft: ["Stacked stone facing, per sq ft (extra)", "Over the stucco price, for the sides picked as stacked stone"],
  barPerFt: ["Bar seating backsplash, per linear foot (extra)", "Raised to 42″ with a bar top overhang"],
  pitGas: ["Gas burner for a fire pit (each)", "Burner, fire glass and key valve"],
  gasLine: ["Gas line", "Price book \"Gas line\""],
  permit: ["Gas line permit (when the customer accepts)", "Billed at cost once known"],
  delivery: ["BBQ island delivery (once per quote option)", "Added by itself to every quote with a BBQ island, however it was made (builder, drawing, price book or ArcSite). Fire pits alone don't get it."],
};
/** The BBQ island delivery fee the quote gets for this design (added by src/lib/bbq-delivery.ts, not by bbqLines), for the builder's preview totals. */
export const bbqDeliveryFor = (d: BbqDesign, p: BbqPrices) => (d.islands.some((i) => i.length !== null) ? p.delivery : 0);
/** Prices David hasn't given yet: the designer warns while any used one is still $0. */
export function unpricedParts(d: BbqDesign, p: BbqPrices): string[] {
  const out: string[] = [];
  if (d.islands.length && !p.islandPerFt) out.push("island");
  if (stoneArea(d) > 0 && !p.stonePerSqft) out.push("stacked stone");
  if (d.islands.some((i) => i.bar || i.barLeg) && !p.barPerFt) out.push("bar seating");
  if (d.firepits.some((f) => f.style && f.fuel === "gas") && !p.pitGas) out.push("fire pit gas burner");
  return [...new Set(out)];
}

export const BBQ_PERMIT_ACCEPT = "Customer authorizes Ryze Outdoor Creations to obtain the required permit(s) for the gas line and agrees to pay all associated permit fees and processing costs.";
export const BBQ_PERMIT_DECLINE = "Customer declines Ryze Outdoor Creations obtaining the permit(s) and assumes responsibility for obtaining any required permits, approvals, inspections, fees, fines, or corrections resulting from proceeding without permits obtained by Ryze Outdoor Creations.";
const PERMIT_NOTE = "Permit fees depend on the city and the permits required, so they aren't known until the permit application. They're billed at cost once known.";

export type BbqLine = { name: string; description: string | null; quantity: number; unit: "EACH" | "SQFT" | "LINFT"; unitPrice: number; unitCost: number; section: string;
  choiceGroup: string | null; isOptional: boolean; qtyNote: string | null; order: number; productId: string | null };

/** The quote lines a design adds. Accessories come straight from the price book (their price, cost and photo). */
export function bbqLines(d: BbqDesign, price: BbqPrices, cost: BbqCosts, acc: Map<string, Accessory>, islandProductId: string | null = null): BbqLine[] {
  const out: BbqLine[] = [];
  const add = (l: Partial<BbqLine> & Pick<BbqLine, "name" | "quantity" | "unit" | "unitPrice">) =>
    out.push({ description: null, unitCost: 0, section: "Outdoor kitchen", choiceGroup: null, isOptional: false, qtyNote: null, order: out.length, productId: null, ...l });
  const finishWords = (i: Island) => {
    const o = islandOutline(i); const stone = o.filter((e) => faceFinish(i, e.key) === "stone");
    return stone.length === 0 ? "stucco facing" : stone.length === o.length ? "stacked stone facing" : `stacked stone on the ${stone.map((e) => e.label.replace(/ \(.*\)$/, "").toLowerCase()).join(", ")}, stucco on the rest`;
  };
  d.islands.forEach((i, n) => {
    if (i.length === null) return;
    const lf = linearFeet(i);
    const l = islandLook(d, n);
    const counter = [l.counterStyle, l.counterColor].filter(Boolean).join(" ");
    const own = n > 0 && !!i.look;
    const colors = own ? [islandUses(i, "stucco") && l.stuccoColor ? `Stucco: ${[l.stuccoColor, stuccoTextureLabel(l.stuccoTexture)].filter(Boolean).join(", ")}` : null,
      islandUses(i, "stone") && l.stoneColor ? `Stacked stone: ${l.stoneColor}` : null].filter(Boolean).join(". ") : "";
    add({ name: `Outdoor kitchen island${d.islands.length > 1 ? ` ${n + 1}` : ""}${i.shape === "L" ? ", L shape" : ""}, ${lf} lin ft`, unit: "LINFT", quantity: lf, unitPrice: price.islandPerFt, unitCost: cost.islandPerFt,
      productId: islandProductId, qtyNote: `${lf} lin ft`,
      description: [`${i.shape === "L" ? `${ft(islandLength(i))} × ${ft(legLength(i))} L shape` : `${ft(islandLength(i))} long`}, 3′ deep, steel frame`, finishWords(i), counter ? `${counter} countertop` : null, colors || null].filter(Boolean).join(". ") + "." });
    const bf = barFeet(i);
    if (bf) add({ name: `Raised bar with seating${d.islands.length > 1 ? `, island ${n + 1}` : ""}`, unit: "LINFT", quantity: bf, unitPrice: price.barPerFt, unitCost: cost.barPerFt, qtyNote: `${bf} lin ft`,
      description: "Backsplash raised to bar height (42″) with a bar top overhang for stools. Extra over the island price." });
  });
  const sa = Math.ceil(stoneArea(d));
  if (sa > 0) add({ name: "Stacked stone facing (upgrade from stucco)", unit: "SQFT", quantity: sa, unitPrice: price.stonePerSqft, unitCost: cost.stonePerSqft, qtyNote: `${sa} sq ft`,
    description: (() => {
      const cs = [...new Set([...(usesStone(d) && d.stoneColor ? [d.stoneColor] : []), ...d.islands.flatMap((i, n) => (n > 0 && i.look && islandUses(i, "stone") && i.look.stoneColor ? [i.look.stoneColor] : []))])];
      return cs.length ? `Color: ${cs.join(", ")}.` : null;
    })() });
  // Accessories: one line per price book item, with how many.
  const counts = new Map<string, number>();
  for (const p of d.items) if (acc.has(p.productId) && !acc.get(p.productId)!.builtIn && d.islands[p.island]) counts.set(p.productId, (counts.get(p.productId) ?? 0) + 1);
  for (const [id, n] of counts) {
    const a = acc.get(id)!;
    const gas = a.kind === "grill" && d.gas ? ` (${d.gas === "natural" ? "natural gas" : "propane"})` : "";
    add({ name: `${a.name.trim()}${gas}`, description: a.description, unit: "EACH", quantity: n, unitPrice: a.price, unitCost: a.cost, productId: a.id });
  }
  if (d.gasLine) add({ name: "Gas line", description: d.gas ? `${d.gas === "natural" ? "Natural gas" : "Propane"} line to the outdoor kitchen.` : null, unit: "EACH", quantity: 1, unitPrice: price.gasLine, unitCost: cost.gasLine });
  d.firepits.forEach((p, n) => {
    if (!p.style) return;
    const name = d.firepits.length > 1 ? ` ${n + 1}` : "";
    const fin = p.finish === "stone" ? "stacked stone" : "stucco";
    const per = pitPricedFeet(p);
    add({ name: `${p.style === "square" ? "Square" : "Rectangle"} fire pit${name}, ${per} lin ft`, unit: "LINFT", quantity: per, unitPrice: price.islandPerFt, unitCost: cost.islandPerFt, section: "Fire pit",
      qtyNote: `${per} lin ft (one side)`,
      description: `${pitSizeWords(p)}. Steel frame, ${fin} facing, ${pitCap(d) ? `${pitCap(d)} tile` : "tile"} cap.` });
    if (p.fuel === "gas") add({ name: `Gas fire pit burner${name}`, unit: "EACH", quantity: 1, unitPrice: price.pitGas, unitCost: cost.pitGas, section: "Fire pit", description: "Burner, fire glass and key valve." });
  });
  if (d.gasLine || d.firepits.some((p) => p.style && p.fuel === "gas")) {
    add({ name: "Accept gas line permit", description: `${BBQ_PERMIT_ACCEPT} ${PERMIT_NOTE}`, unit: "EACH", quantity: 1, unitPrice: price.permit, unitCost: price.permit, choiceGroup: "Gas line permit", section: "Permit" });
    add({ name: "Decline gas line permit", description: BBQ_PERMIT_DECLINE, unit: "EACH", quantity: 1, unitPrice: 0, choiceGroup: "Gas line permit", section: "Permit", isOptional: true });
  }
  return out;
}
