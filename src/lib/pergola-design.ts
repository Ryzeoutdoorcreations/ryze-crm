/**
 * 3D pergola designer (David, 2026-12-03). Reps build the pergola with the client on the iPad while quoting: size, main post
 * color, rafter color, ceiling color, fan and light options and where they go, and a lattice or solid top. The design is
 * saved on the quote (Quote.pergolaDesign, plus a picture in QuoteImage source "pergola3d"), shown on the customer proposal,
 * and handed to the pergola installer on the pergola work order.
 *
 * A quote with a pergola on it can't be sent or presented until every item on the checklist below is done.
 * The color, fan and light lists live in Settings > Pergola designer (the defaults are placeholders until David sends his).
 *
 * Shared by the server and the browser: no database code here.
 */

export type Spot = { x: number; y: number };
export type Post = { row: "f" | "b"; x: number };
export type Wall = "straight" | "corner-left" | "corner-right";
export const WALL_LABEL: Record<Wall, string> = { straight: "Straight wall", "corner-left": "L corner, house on the left", "corner-right": "L corner, house on the right" };
/** Which side has a house wall, for an attached pergola in an L corner (null = no side wall). */
export const sideWall = (d: Pick<PergolaDesign, "mount" | "wall">) => d.mount !== "attached" ? null : d.wall === "corner-left" ? "left" : d.wall === "corner-right" ? "right" : null;
export type PergolaDesign = {
  /** Feet, overall (edge to edge of the roof). null = not set yet (the preview shows a 12 × 12 ghost). */
  width: number | null;
  depth: number | null;
  height: number | null;
  mount: "freestanding" | "attached";
  /** Attached only: a straight house wall along the back, or an L-shaped corner of the house (back wall plus a side wall). */
  wall: Wall;
  top: "lattice" | "solid" | null;
  postColor: string | null;
  rafterColor: string | null;
  /** Underside of a solid top. Not used for lattice. */
  ceilingColor: string | null;
  /** Fan option name from Settings, or NONE for "no fan". null = not chosen yet. */
  fan: string | null;
  light: string | null;
  /** Where each fan / light goes, as 0..1 across the width (x, left to right from the front) and depth (y, front to back). */
  fans: Spot[];
  lights: Spot[];
  notes: string;
  /** Where each post is: front or back beam, feet from the left end. null = the standard layout (see standardPosts). */
  posts: Post[] | null;
};
export const NONE = "none";

export const EMPTY_DESIGN: PergolaDesign = { width: null, depth: null, height: null, mount: "freestanding", wall: "straight", top: null, postColor: null, rafterColor: null,
  ceilingColor: null, fan: null, light: null, fans: [], lights: [], notes: "", posts: null };
export const PREVIEW_SIZE = { width: 12, depth: 12, height: 9 };
export const LIMITS = { min: 6, max: 40, minHeight: 7, maxHeight: 14, maxFans: 4, maxLights: 16, maxPosts: 8 };

/**
 * Post rule (David, 2026-12-03): a post can go anywhere along its beam but must stay at least 1 ft in from the ends.
 * The beams run 1 ft in from the front and back edges too, so the standard layout has a post 1 ft in from each corner.
 */
export const POST_EDGE = 1;
const clampPost = (x: number, W: number) => Math.min(W - POST_EDGE, Math.max(POST_EDGE, Math.round(x * 4) / 4));
/** Standard layout: corners (1 ft in) plus one about every 12 ft between them. */
export function standardPosts(W: number, mount: PergolaDesign["mount"], wall: Wall = "straight"): Post[] {
  const span = W - POST_EDGE * 2;
  const n = Math.max(2, Math.ceil(span / 12) + 1);
  const rows: Post["row"][] = mount === "attached" ? ["f"] : ["f", "b"];
  const all = rows.flatMap((row) => Array.from({ length: n }, (_, i) => ({ row, x: POST_EDGE + (i * span) / (n - 1) })));
  // L corner: the front beam's end at the side wall is held by the wall, so that end post isn't needed.
  const side = sideWall({ mount, wall });
  return side === "left" ? all.filter((p) => p.x > POST_EDGE) : side === "right" ? all.filter((p) => p.x < W - POST_EDGE) : all;
}
/** The posts to build, with the 1 ft rule applied and in order (front left to right, then back). Attached pergolas have no back row. */
export function postLayout(d: PergolaDesign): (Post & { id: string })[] {
  const W = d.width ?? PREVIEW_SIZE.width;
  const list = (d.posts ?? standardPosts(W, d.mount, d.wall)).filter((p) => d.mount !== "attached" || p.row === "f");
  return list.map((p) => ({ row: p.row, x: clampPost(p.x, W) })).sort((a, b) => (a.row === b.row ? a.x - b.x : a.row === "f" ? -1 : 1))
    .map((p, i) => ({ ...p, id: `${p.row}${i}` }));
}
export function postSummary(d: PergolaDesign) {
  const all = postLayout(d);
  const front = all.filter((p) => p.row === "f").length, back = all.length - front;
  return `${all.length} (${front} front${d.mount === "attached" ? "" : `, ${back} back`})${d.posts === null ? "" : ", custom spots"}`;
}
/** Where each post goes, in words, for the installer. */
export const postWords = (d: PergolaDesign) => postLayout(d).map((p) => `${p.row === "f" ? "Front" : "Back"} beam: ${ft(p.x)} from the left end`);

export type ColorChoice = { name: string; hex: string };
export type PergolaChoices = { postColors: ColorChoice[]; rafterColors: ColorChoice[]; ceilingColors: ColorChoice[]; fans: string[]; lights: string[] };

/** "Name | #hex" per line. A line without a usable color gets a neutral gray. */
export function parseColors(text: string): ColorChoice[] {
  return text.split("\n").map((l) => l.trim()).filter(Boolean).map((l) => {
    const [name, hex] = l.split("|").map((s) => s.trim());
    return { name, hex: /^#[0-9a-f]{6}$/i.test(hex ?? "") ? hex.toLowerCase() : "#9ca3af" };
  }).filter((c) => c.name);
}
export const parseList = (text: string) => [...new Set(text.split("\n").map((l) => l.trim()).filter(Boolean))];

export const colorHex = (list: ColorChoice[], name: string | null, fallback: string) => list.find((c) => c.name === name)?.hex ?? fallback;
/** The 3D colors for a design (unpicked parts are a neutral gray). */
export const designPalette = (d: PergolaDesign, c: PergolaChoices) => ({ post: colorHex(c.postColors, d.postColor, "#d6d3d1"),
  rafter: colorHex(c.rafterColors, d.rafterColor, "#d6d3d1"), ceiling: colorHex(c.ceilingColors, d.ceilingColor, "#e7e5e4") });

/** Light options with "strip" or "string" in the name run along the beams; everything else is a puck/can light at each spot. */
export const lightKind = (name: string | null) => !name || name === NONE ? "none" : /string/i.test(name) ? "string" : /strip|rope|tape/i.test(name) ? "strip" : "puck";

/** Makes whatever was saved (or posted) into a clean design. */
export function cleanDesign(raw: unknown): PergolaDesign {
  const r = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  const num = (v: unknown, lo: number, hi: number) => { const n = Number(v); return v === null || v === "" || v === undefined || !Number.isFinite(n) ? null : Math.min(hi, Math.max(lo, Math.round(n * 2) / 2)); };
  const str = (v: unknown) => (typeof v === "string" && v.trim() ? v.trim().slice(0, 80) : null);
  const spots = (v: unknown, max: number) => (Array.isArray(v) ? v : []).slice(0, max).map((s) => ({ x: Math.min(1, Math.max(0, Number(s?.x) || 0)), y: Math.min(1, Math.max(0, Number(s?.y) || 0)) }));
  const fan = str(r.fan), light = str(r.light);
  return {
    width: num(r.width, LIMITS.min, LIMITS.max), depth: num(r.depth, LIMITS.min, LIMITS.max), height: num(r.height, LIMITS.minHeight, LIMITS.maxHeight),
    mount: r.mount === "attached" ? "attached" : "freestanding",
    wall: r.wall === "corner-left" || r.wall === "corner-right" ? r.wall : "straight",
    top: r.top === "lattice" || r.top === "solid" ? r.top : null,
    postColor: str(r.postColor), rafterColor: str(r.rafterColor), ceilingColor: str(r.ceilingColor),
    fan, light,
    fans: fan && fan !== NONE ? spots(r.fans, LIMITS.maxFans) : [],
    lights: light && light !== NONE ? spots(r.lights, LIMITS.maxLights) : [],
    notes: typeof r.notes === "string" ? r.notes.slice(0, 1000) : "",
    posts: Array.isArray(r.posts) ? r.posts.slice(0, LIMITS.maxPosts * 2).filter((p) => p && (p.row === "f" || p.row === "b") && Number.isFinite(Number(p.x)))
      .map((p) => ({ row: p.row as Post["row"], x: Math.max(0, Math.min(LIMITS.max, Number(p.x))) })) : null,
  };
}

export type CheckItem = { key: string; label: string; done: boolean; value?: string };
/** What the rep has to fill in before a pergola quote can go to the client. */
export function designChecklist(d: PergolaDesign | null): CheckItem[] {
  const x = d ?? EMPTY_DESIGN;
  const fanOn = !!x.fan && x.fan !== NONE, lightOn = !!x.light && x.light !== NONE;
  const items: CheckItem[] = [
    { key: "size", label: "Size (width, depth, height)", done: !!(x.width && x.depth && x.height), value: x.width && x.depth && x.height ? `${ft(x.width)} × ${ft(x.depth)}, ${ft(x.height)} tall` : undefined },
    { key: "top", label: "Top style (lattice or solid)", done: !!x.top, value: x.top ? (x.top === "solid" ? "Solid" : "Lattice") : undefined },
    { key: "postColor", label: "Main post color", done: !!x.postColor, value: x.postColor ?? undefined },
    { key: "rafterColor", label: "Rafter color", done: !!x.rafterColor, value: x.rafterColor ?? undefined },
  ];
  if (x.top !== "lattice") items.push({ key: "ceilingColor", label: "Ceiling color", done: !!x.ceilingColor, value: x.ceilingColor ?? undefined });
  items.push({ key: "fan", label: "Fan option", done: !!x.fan, value: x.fan ? (fanOn ? x.fan : "No fan") : undefined });
  if (fanOn) items.push({ key: "fanSpots", label: "Fan placement", done: x.fans.length > 0, value: x.fans.length ? `${x.fans.length} placed` : undefined });
  items.push({ key: "light", label: "Light option", done: !!x.light, value: x.light ? (lightOn ? x.light : "No lights") : undefined });
  if (lightOn && lightKind(x.light) === "puck") items.push({ key: "lightSpots", label: "Light placement", done: x.lights.length > 0, value: x.lights.length ? `${x.lights.length} placed` : undefined });
  return items;
}
export const designComplete = (d: PergolaDesign | null) => designChecklist(d).every((i) => i.done);
export const missingItems = (d: PergolaDesign | null) => designChecklist(d).filter((i) => !i.done).map((i) => i.label.replace(/ \(.*\)$/, "").toLowerCase());

export function ft(n: number) { const whole = Math.floor(n); const inch = Math.round((n - whole) * 12); return inch ? `${whole}′ ${inch}″` : `${whole}′`; }

/** Where a spot is, in words, for the installer: feet from the front-left corner of the roof. */
export const spotWords = (s: Spot, d: PergolaDesign) => {
  const w = d.width ?? PREVIEW_SIZE.width, dp = d.depth ?? PREVIEW_SIZE.depth;
  return `${ft(Math.round(s.x * w * 2) / 2)} from the left edge, ${ft(Math.round(s.y * dp * 2) / 2)} from the front edge`;
};

/** The design as label/value rows (proposal, work order). No prices. */
export function designRows(d: PergolaDesign): { label: string; value: string }[] {
  const rows = designChecklist(d).filter((i) => i.value && !["fanSpots", "lightSpots"].includes(i.key))
    .map((i) => ({ label: i.label.replace(/ \(.*\)$/, "").replace(/ option$/, "").replace(/^Light$/, "Lights"), value: i.value! }));
  rows.splice(1, 0, { label: "Mount", value: d.mount === "attached" ? `Attached to the house · ${WALL_LABEL[d.wall]}` : "Freestanding" }, { label: "Posts", value: postSummary(d) });
  const fanOn = d.fan && d.fan !== NONE, lightOn = d.light && d.light !== NONE;
  if (fanOn) rows.push({ label: "How many fans", value: `${d.fans.length}` });
  if (lightOn && lightKind(d.light) === "puck") rows.push({ label: "How many lights", value: `${d.lights.length}` });
  return rows;
}

export const DEFAULT_CHOICES = {
  postColors: "White | #f4f4f1\nAlmond | #e8dcc4\nDesert Sand | #c9b18c\nAdobe | #a8714f\nBronze | #5a4636\nCharcoal | #3a3c3f\nBlack | #1b1b1c",
  rafterColors: "White | #f4f4f1\nAlmond | #e8dcc4\nDesert Sand | #c9b18c\nAdobe | #a8714f\nBronze | #5a4636\nCharcoal | #3a3c3f\nBlack | #1b1b1c",
  ceilingColors: "White | #f4f4f1\nAlmond | #e8dcc4\nDesert Sand | #c9b18c\nWood grain (light) | #c49a6c\nWood grain (dark) | #7a5233\nCharcoal | #3a3c3f",
  fans: "52\" outdoor ceiling fan\n60\" outdoor ceiling fan\n52\" fan with light kit",
  lights: "LED can lights\nLED puck lights\nLED strip lights (along beams)\nString lights",
};
