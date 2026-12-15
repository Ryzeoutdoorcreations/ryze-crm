/**
 * 3D pergola designer (David, 2026-12-03). Reps build the pergola with the client on the iPad while quoting: size, main post
 * color, rafter color, top cover and ceiling colors, fan and light options and where they go, and a lattice or solid top. The design is
 * saved on the quote option (QuoteOption.pergolaDesign, plus a picture in QuoteImage source "pergola3d" with that option's id), shown on the customer proposal,
 * and handed to the pergola installer on the pergola work order.
 *
 * A quote with a pergola on it can't be sent or presented until every item on the checklist below is done.
 * The color, fan and light lists live in Settings > Pergola designer (Ryze's colors, fan and lights).
 *
 * Shared by the server and the browser: no database code here.
 */

export type Spot = { x: number; y: number };
export type Post = { row: "f" | "b"; x: number };
export type Wall = "straight" | "corner-left" | "corner-right";
/**
 * Privacy wall (David, 2026-12-03): 2×6 boards run left to right from post to post along one side. It hangs from the top
 * down: `drop` is how far down from the bottom of the beam it comes (feet; the post height or more = full height).
 */
export type Side = "front" | "back" | "left" | "right";
export type PrivacyWall = { side: Side; drop: number };
export const SIDE_LABEL: Record<Side, string> = { front: "Front", back: "Back", left: "Left side", right: "Right side" };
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
  /** The top cover of a solid roof (the side you see from above). Separate from the ceiling underneath. Not used for lattice. */
  coverColor: string | null;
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
  /** Privacy walls, at most one per side. */
  privacy: PrivacyWall[];
};
export const NONE = "none";

export const EMPTY_DESIGN: PergolaDesign = { width: null, depth: null, height: null, mount: "freestanding", wall: "straight", top: null, postColor: null, rafterColor: null,
  coverColor: null, ceilingColor: null, fan: null, light: null, fans: [], lights: [], notes: "", posts: null, privacy: [] };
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
/** Width changed: custom posts keep their place proportionally (standard posts re-lay themselves), still 1 ft from the ends. */
export function scalePosts(d: PergolaDesign, newW: number): Post[] | null {
  if (!d.posts) return null;
  const oldW = d.width ?? PREVIEW_SIZE.width;
  return postLayout(d).map((p) => ({ row: p.row, x: POST_EDGE + ((p.x - POST_EDGE) * (newW - POST_EDGE * 2)) / Math.max(1, oldW - POST_EDGE * 2) }));
}
/** A new roof size (feet), e.g. from resizing the pergola's footprint on the site drawing (David 2026-12-15): rounded to
 *  the half foot and kept in the limits like the designer does, with custom posts moved along. */
export function resizePergola(d: PergolaDesign, width: number, depth: number): PergolaDesign {
  const fit = (n: number) => Math.min(LIMITS.max, Math.max(LIMITS.min, Math.round(n * 2) / 2));
  const W = fit(width), D = fit(depth);
  if (W === d.width && D === d.depth) return d;
  return { ...d, width: W, depth: D, posts: scalePosts(d, W) };
}
export function postSummary(d: PergolaDesign) {
  const all = postLayout(d);
  const front = all.filter((p) => p.row === "f").length, back = all.length - front;
  return `${all.length} (${front} front${d.mount === "attached" ? "" : `, ${back} back`})${d.posts === null ? "" : ", custom spots"}`;
}
/** Where each post goes, in words, for the installer. */
export const postWords = (d: PergolaDesign) => postLayout(d).map((p) => `${p.row === "f" ? "Front" : "Back"} beam: ${ft(p.x)} from the left end`);

/** Sides that can take a privacy wall: not where the house is (the back of an attached pergola, or an L corner's side wall). */
export function privacySides(d: Pick<PergolaDesign, "mount" | "wall">): Side[] {
  const side = sideWall(d);
  return (["front", "back", "left", "right"] as const).filter((s) => !(s === "back" && d.mount === "attached") && s !== side);
}
/** The privacy walls that apply to this design (sides the house now covers are dropped), in front/back/left/right order. */
export const privacyLayout = (d: PergolaDesign) => { const ok = privacySides(d); return ok.map((s) => d.privacy.find((p) => p.side === s)).filter((p): p is PrivacyWall => !!p); };
/** How far down a wall comes, in words. */
export const dropWords = (w: PrivacyWall, d: PergolaDesign) => w.drop >= (d.height ?? PREVIEW_SIZE.height) ? "full height" : `${ft(w.drop)} down from the top`;
export const privacySummary = (d: PergolaDesign) => privacyLayout(d).map((w) => `${SIDE_LABEL[w.side]} (${dropWords(w, d)})`).join(", ");

/** `img`: an optional picture of the real material (a site path like /bbq/stone/x.webp, or an https link). */
export type ColorChoice = { name: string; hex: string; img?: string };
export type PergolaChoices = { postColors: ColorChoice[]; rafterColors: ColorChoice[]; coverColors: ColorChoice[]; ceilingColors: ColorChoice[]; fans: string[]; lights: string[] };

/** "Name | #hex" per line, optionally "| picture link" after it. A line without a usable color gets a neutral gray. */
export function parseColors(text: string): ColorChoice[] {
  return text.split("\n").map((l) => l.trim()).filter(Boolean).map((l) => {
    const [name, hex, img] = l.split("|").map((s) => s.trim());
    const c: ColorChoice = { name, hex: /^#[0-9a-f]{6}$/i.test(hex ?? "") ? hex.toLowerCase() : "#9ca3af" };
    if (img && /^(\/(?!\/)[\w\-./]+|https:\/\/[^\s"'()<>]+)$/.test(img)) c.img = img;
    return c;
  }).filter((c) => c.name);
}
/** CSS background for a color swatch: the material's picture when there is one, else the flat color. */
export const swatchBg = (c: { hex: string; img?: string | null }) => (c.img ? `${c.hex} url("${c.img}") center / cover` : c.hex);
export const parseList = (text: string) => [...new Set(text.split("\n").map((l) => l.trim()).filter(Boolean))];

export const colorHex = (list: ColorChoice[], name: string | null, fallback: string) => list.find((c) => c.name === name)?.hex ?? fallback;
/** The 3D colors for a design (unpicked parts are a neutral gray). */
export const designPalette = (d: PergolaDesign, c: PergolaChoices) => ({ post: colorHex(c.postColors, d.postColor, "#d6d3d1"),
  rafter: colorHex(c.rafterColors, d.rafterColor, "#d6d3d1"), cover: colorHex(c.coverColors, d.coverColor, "#f1f1ee"), ceiling: colorHex(c.ceilingColors, d.ceilingColor, "#e7e5e4") });

/** Light options with "strip" or "string" in the name run along the beams; everything else is a puck/can light at each spot. */
export const lightKind = (name: string | null) => !name || name === NONE ? "none" : /string/i.test(name) ? "string" : /strip|rope|tape/i.test(name) ? "strip" : "puck";

const SIDES: unknown[] = ["front", "back", "left", "right"];
/** Makes whatever was saved (or posted) into a clean design. */
/*
 * More than one pergola on a quote (David 2026-12-05). QuoteOption.pergolaDesign holds one design (as before) or
 * { pergolas: [design, design, …] } once a second one is added. cleanDesign() on either gives pergola 1, so screens that
 * only know one pergola keep working; pergolasOf() gives them all.
 */
export const MAX_PERGOLAS = 4;
export function pergolasOf(raw: unknown): PergolaDesign[] {
  if (!raw || typeof raw !== "object") return [];
  const list = (raw as { pergolas?: unknown }).pergolas;
  return Array.isArray(list) ? list.slice(0, MAX_PERGOLAS).map((x) => cleanDesign(x)) : [cleanDesign(raw)];
}
/** What goes in QuoteOption.pergolaDesign: one design as it always was, or the list. */
export const packPergolas = (list: PergolaDesign[]): PergolaDesign | { pergolas: PergolaDesign[] } | null =>
  list.length === 0 ? null : list.length === 1 ? list[0] : { pergolas: list.slice(0, MAX_PERGOLAS) };
/** Picture source on QuoteImage for pergola n (0 = the first, "pergola3d" as before). */
export const pergolaImageSource = (n: number) => (n === 0 ? "pergola3d" : `pergola3d:${n + 1}`);

export function cleanDesign(raw: unknown): PergolaDesign {
  if (raw && typeof raw === "object" && Array.isArray((raw as { pergolas?: unknown }).pergolas)) raw = (raw as { pergolas: unknown[] }).pergolas[0];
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
    postColor: str(r.postColor), rafterColor: str(r.rafterColor), coverColor: str(r.coverColor), ceilingColor: str(r.ceilingColor),
    fan, light,
    fans: fan && fan !== NONE ? spots(r.fans, LIMITS.maxFans) : [],
    lights: light && light !== NONE ? spots(r.lights, LIMITS.maxLights) : [],
    notes: typeof r.notes === "string" ? r.notes.slice(0, 1000) : "",
    posts: Array.isArray(r.posts) ? r.posts.slice(0, LIMITS.maxPosts * 2).filter((p) => p && (p.row === "f" || p.row === "b") && Number.isFinite(Number(p.x)))
      .map((p) => ({ row: p.row as Post["row"], x: Math.max(0, Math.min(LIMITS.max, Number(p.x))) })) : null,
    privacy: (Array.isArray(r.privacy) ? r.privacy : []).filter((w, i, a) => w && SIDES.includes(w.side) && a.findIndex((v) => v?.side === w.side) === i)
      .map((w) => ({ side: w.side as Side, drop: Math.min(LIMITS.maxHeight, Math.max(1, Math.round((Number(w.drop) || 4) * 2) / 2)) })),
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
  if (x.top !== "lattice") items.push({ key: "coverColor", label: "Top cover color", done: !!x.coverColor, value: x.coverColor ?? undefined });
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
  if (privacyLayout(d).length) rows.push({ label: "Privacy wall", value: `${privacySummary(d)} · 2×6 boards, left to right` });
  return rows;
}

/** Ryze's colors (David, 2026-12-03, from the manufacturer chart; Maplewood left out). Hex codes are close matches for the 3D picture. */
const RYZE_COLORS = "Slate | #4a5459\nPewter | #b9c3c4\nEbony | #1c1a1a\nSiennawood | #4a3a2c\nBeachwood | #b3ad9c\nDriftwood | #8d918e\nWhite | #e9ecea";
export const DEFAULT_CHOICES = {
  postColors: RYZE_COLORS,
  rafterColors: RYZE_COLORS,
  coverColors: RYZE_COLORS,
  ceilingColors: RYZE_COLORS,
  // David, 2026-12-03: one option each.
  fans: "Standard 52\" fan",
  lights: "Standard LED recessed lights",
};

// ───────────── Pricing (David, 2026-12-03) ─────────────
/** Ryze's pergola prices. Edit in Settings > Pergola designer. */
export type PergolaPrices = { perSqft: number; attached: number; post: number; fan: number; light: number; privacyPerSqft: number; permit: number };
export const DEFAULT_PRICES: PergolaPrices = { perSqft: 59, attached: 500, post: 379, fan: 650, light: 200, privacyPerSqft: 40, permit: 0 };
/** What each part costs Ryze (David, 2026-12-03), for margin and commission. Same keys; the permit is passed through at cost. */
export type PergolaCosts = Omit<PergolaPrices, "permit">;
export const DEFAULT_COSTS: PergolaCosts = { perSqft: 26, attached: 0, post: 0, fan: 350, light: 40, privacyPerSqft: 25 };
export const PERMIT_NOTE = "Permit fees depend on the city and the permits required, so they aren't known until the permit application. They're billed at cost once known.";
export const PERMIT_ACCEPT = "Customer authorizes Ryze Outdoor Creations to obtain the required permit(s) and agrees to pay all associated permit fees and processing costs.";
export const PERMIT_DECLINE = "Customer declines Ryze Outdoor Creations obtaining the permit(s) and assumes responsibility for obtaining any required permits, approvals, inspections, fees, fines, or corrections resulting from proceeding without permits obtained by Ryze Outdoor Creations.";

/** Square feet of privacy wall: each wall's post-to-post length × how far down it comes. */
export function privacyArea(d: PergolaDesign) {
  const D = d.depth ?? PREVIEW_SIZE.depth, H = d.height ?? PREVIEW_SIZE.height;
  const posts = postLayout(d);
  const span = (row: Post["row"]) => { const xs = posts.filter((p) => p.row === row).map((p) => p.x); return xs.length > 1 ? xs[xs.length - 1] - xs[0] : 0; };
  return privacyLayout(d).reduce((sum, w) => {
    const len = w.side === "front" ? span("f") : w.side === "back" ? span("b") : d.mount === "attached" ? D - POST_EDGE : D - POST_EDGE * 2;
    return sum + Math.max(0, len) * Math.min(w.drop, H);
  }, 0);
}

export type DesignLine = { name: string; description: string | null; quantity: number; unit: "EACH" | "SQFT"; unitPrice: number; unitCost: number; section: string;
  choiceGroup: string | null; isOptional: boolean; qtyNote: string | null; order: number };

/** The quote lines a design adds (David's prices). Lines only appear once the part is chosen. */
export function pergolaLines(d: PergolaDesign, price: PergolaPrices, cost: PergolaCosts = DEFAULT_COSTS, opts: { noPermit?: boolean } = {}): DesignLine[] {
  const out: DesignLine[] = [];
  const add = (l: Omit<DesignLine, "section" | "choiceGroup" | "isOptional" | "qtyNote" | "order" | "unitCost"> & Partial<DesignLine>) =>
    out.push({ section: "Pergola", choiceGroup: null, isOptional: false, qtyNote: null, unitCost: 0, order: out.length, ...l });
  const wiring = "Wiring inside the pergola only; not connected to the house electrical.";
  if (d.width && d.depth && d.top) {
    const area = Math.round(d.width * d.depth * 100) / 100;
    const colors = [d.postColor && `posts ${d.postColor}`, d.rafterColor && `rafters ${d.rafterColor}`, d.top === "solid" && d.coverColor && `top cover ${d.coverColor}`,
      d.top === "solid" && d.ceilingColor && `ceiling ${d.ceilingColor}`].filter(Boolean).join(", ");
    add({ name: `Pergola, ${d.top === "solid" ? "solid" : "lattice"} top, ${ft(d.width)} × ${ft(d.depth)}`, unit: "SQFT", quantity: area, unitPrice: price.perSqft, unitCost: cost.perSqft,
      description: [d.height ? `${ft(d.height)} tall` : null, colors ? `Colors: ${colors}` : null].filter(Boolean).join(". ") || null, qtyNote: `${area} sq ft` });
  }
  if (d.mount === "attached") add({ name: "Pergola attached to the house", description: WALL_LABEL[d.wall], unit: "EACH", quantity: 1, unitPrice: price.attached, unitCost: cost.attached });
  if (d.width) { const n = postLayout(d).length; if (n) add({ name: "Pergola posts", description: null, unit: "EACH", quantity: n, unitPrice: price.post, unitCost: cost.post }); }
  if (d.fan && d.fan !== NONE && d.fans.length) add({ name: `Pergola fan: ${d.fan}`, description: `Standard outdoor fan. ${wiring}`, unit: "EACH", quantity: d.fans.length, unitPrice: price.fan, unitCost: cost.fan });
  if (d.light && d.light !== NONE) {
    const n = lightKind(d.light) === "puck" ? d.lights.length : 1;
    if (n) add({ name: `Pergola lights: ${d.light}`, description: wiring, unit: "EACH", quantity: n, unitPrice: price.light, unitCost: cost.light });
  }
  const pa = Math.ceil(privacyArea(d));
  if (pa > 0) add({ name: "Pergola privacy wall", description: `2×6 boards running left to right, post to post: ${privacySummary(d)}.`, unit: "SQFT", quantity: pa, unitPrice: price.privacyPerSqft, unitCost: cost.privacyPerSqft, qtyNote: `${pa} sq ft` });
  if (out.length && !opts.noPermit) {
    add({ name: "Accept permit cost", description: `${PERMIT_ACCEPT} ${PERMIT_NOTE}`, unit: "EACH", quantity: 1, unitPrice: price.permit, unitCost: price.permit, choiceGroup: "Permit", section: "Permit" });
    add({ name: "Decline permit", description: PERMIT_DECLINE, unit: "EACH", quantity: 1, unitPrice: 0, choiceGroup: "Permit", section: "Permit", isOptional: true });
  }
  return out;
}
/** Every pergola's lines: later ones are named "Pergola 2 …" in their own section, and the permit choice comes once. */
export function allPergolaLines(list: PergolaDesign[], price: PergolaPrices, cost: PergolaCosts = DEFAULT_COSTS): DesignLine[] {
  if (list.length <= 1) return list[0] ? pergolaLines(list[0], price, cost) : [];
  const out: DesignLine[] = [];
  list.forEach((d, n) => {
    for (const l of pergolaLines(d, price, cost, { noPermit: true }))
      out.push({ ...l, name: l.name.replace(/^Pergola/, `Pergola ${n + 1}`), section: `Pergola ${n + 1}`, order: out.length });
  });
  const permit = out.length ? pergolaLines(list.find((d) => pergolaLines(d, price, cost).length) ?? list[0], price, cost).filter((x) => x.choiceGroup === "Permit") : [];
  for (const l of permit) out.push({ ...l, order: out.length });
  return out;
}
