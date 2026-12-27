/**
 * Site drawings (RyzeOS's own ArcSite, David 2026-12-03). Shared by the drawing screen (browser) and the server, so
 * both measure the same way. No database or server code in here.
 *
 * A drawing is a list of shapes, drawn on a grid in feet (like ArcSite) or traced on the satellite map:
 *  - area  (turf, pavers, gravel…): a closed outline, measured in square feet (and its perimeter in feet)
 *  - line  (curbing, walls, fence…): an open line, measured in linear feet
 *  - count (trees, lights, fire pits…): dropped pins, each pin is one
 *  - text  (notes and callouts): words on the drawing, never priced. points[0] is where the words sit,
 *          points[1] (callouts only) is the spot the arrow points at
 * Each shape carries price book items; "Make quote" turns every item into quote lines (quantity = the measurement × factor).
 */

import polygonClipping from "polygon-clipping";
import { isDoorType, type DoorType } from "./house-doors";
import { isPlantModel, type PlantModelKey } from "./plant-models";
export type Pt = [number, number]; // [lat, lng]
export type ShapeKind = "area" | "line" | "count" | "text";
/** What an item's quantity is based on: the shape's main measurement, an area's perimeter, or a fixed number. */
export type Basis = "measure" | "perimeter" | "fixed";
/** `fringe` (David 2026-12-15): the turf the rep picked for a putting green's fringe, quoted on the green's edge × `factor` ft wide. */
export type ShapeItem = { productId: string; basis: Basis; factor: number; fringe?: boolean };
/** How wide a putting green's fringe is when the rep hasn't changed it, in feet. */
export const FRINGE_FT_DEFAULT = 1;
/** The fringe square feet of a fringe item: the green's edge (perimeter) × the fringe width, rounded up. */
export const fringeSqFt = (it: ShapeItem, m: Measured) => Math.max(0, Math.ceil(m.perimeter * (Number.isFinite(it.factor) ? it.factor : FRINGE_FT_DEFAULT) - 1e-6));
export type Shape = {
  id: string;
  kind: ShapeKind;
  category: string;
  label: string;
  points: Pt[];
  /** The rep's own number when the satellite measurement is off (trees in the way, new build) */
  override?: number | null;
  /** A cutout (pool, planter) taken out of another area's square feet */
  subtractFrom?: string | null;
  items: ShapeItem[];
  /** Hook for the 3D pergola designer: the design made for this pergola area, once that tool exists */
  pergolaDesignId?: string | null;
  /** Placed by the Pergola / Outdoor kitchen / Fire pit builders inside the drawing (David 2026-12-05): its footprint on the
   *  drawing. Priced by the builder's own quote lines, never by drawing items. `rot` = how far the design is turned. */
  design?: DesignTag | null;
  /** Pergolas: which of the quote's pergolas this is (0 / unset = the first; David 2026-12-05) */
  designIdx?: number;
  notes?: string | null;
  /** "Add Dimensions": every side shows a dimension line on the drawing and its picture */
  dims?: boolean;
  /** Symbols (counts): how wide each one is drawn, in feet. Text: how big the letters are (1 = normal, 2 = twice as big) */
  size?: number | null;
  /** Fill picked with the Fill tool or the Style button (David 2026-12-03): "#rrggbb" a plain colour, "p:turf" a built-in
   *  pattern, "f:<id>" a picture from Settings › Drawing shapes › Fill colours & textures. Wins over the product's fill. */
  fill?: string | null;
  /** Line look picked from the bottom bar: a colour (lines and outlines) and dashes */
  color?: string | null;
  dash?: "dashed" | "dotted" | "brick" | null;
  /** Layer: higher is drawn on top (Bring to Front / Send to Back). Unset is 0. */
  z?: number;
  /** A turf roll: its width is fixed (15 ft) so only its length can change. `e` is which sides are the width (0: sides 0 and 2, 1: sides 1 and 3). */
  lock?: { w: number; e: 0 | 1 } | null;
  /** Custom-shape symbols (a product with a drawing shape): how far it's turned, in degrees clockwise */
  rot?: number;
  /** Placed from the Shapes library (David 2026-12-10): the shape it's drawn as, "lib:<key>" (built in) or a Settings ›
   *  Drawing shapes id. Only on counts; wins over its product's shape. */
  sym?: string | null;
  /** Turf: degrees the rolls are turned from the area's longest side (0 = along it). Blades are directional, so every roll runs the same way. */
  rollTurn?: number;
  /** A filled outline: what it was before the product went on, so deleting the product leaves the lines (David 2026-12-03) */
  from?: { category: string; label: string } | null;
  /** Block walls: the block colour (a WALL_COLORS key), shown in 3D and on the quote. Unset = the first colour. */
  wallColor?: string | null;
  /** Block walls (David 2026-12-03): how tall the wall is, in inches. Blocks stack 4" a layer, so 24" = 6 layers. Unset = 24". */
  wallH?: number | null;
  /** "Wall" lines (category structure): a side of the yard outline marked as the house, so View in 3D builds it house high (David 2026-12-26) */
  houseWall?: boolean;
  /** Stacked stone facing on a masonry (CMU) wall (David 2026-12-15): which face gets stone ("front" = the left side walking
   *  the wall the way it was drawn) and the stone colour's name. Unset = no stone. */
  stone?: { face: StoneFace; color: string } | null;
  /** Travertine cap on top of a masonry (CMU) wall (David 2026-12-15): 12" x 12" caps, one per foot of wall */
  cap?: boolean;
  /** The travertine cap's colour (a TRAVERTINE_COLORS key, David 2026-12-15). Unset = Ivory. */
  capColor?: string | null;
  /** Raised area (David 2026-12-14): a filled area (pavers on top of a block wall, a raised patio…) built up this many inches above
   *  the ground. Only changes View in 3D: the wall around it is priced as its own line, the pavers are priced the same. Unset = ground level. */
  raise?: number | null;
  /** Doors on the house (David 2026-12-05): which door this is (a DOOR_TYPES key). Only on category "door" lines. */
  doorType?: DoorType | null;
  /** Trees / plants (David 2026-12-06): this plant's own 3D look, over its price book item's. Unset = the item's. */
  plant?: PlantModelKey | null;
  /** Covered patio (David 2026-12-06): a flat roof, or one that matches the house's pitch. Unset = flat. */
  roof?: "flat" | "pitch" | null;
  /** House (David 2026-12-26): how many stories View in 3D builds. Unset = 1. */
  stories?: 1 | 2 | null;
  /** Covered patio: posts the rep took out in View in 3D (their numbers, counted round the outline). */
  noPosts?: number[] | null;
  /** Drawn with the Circle tool (David 2026-12-09): stays round when resized, and its diameter can be typed */
  circle?: boolean;
  /** Curved sides (Arc tool, David 2026-12-15): the point numbers that sit along a curve between two corners. The curve
   *  is saved as real points, so every measurement uses it; this only says which points are corners and which aren't. */
  arcPts?: number[];
};
/** Filled areas that can be raised (Shape.raise); outlines given a fill colour can be too. */
export const RAISE_CATS = ["turf", "putting_green", "pavers", "concrete", "gravel", "planter", "area_other"];
/** The satellite picture lined up under the drawing: turned `rot` degrees, scaled by `scale`, then moved dx/dy feet (calibration). */
export type SatFit = { rot: number; scale: number; dx: number; dy: number };
/** `origin` is the fixed spot the grid is measured from, so the 1-foot grid lines stay put between visits. */
/** The client's 3D pergola / BBQ design dropped into the yard (View in 3D, David 2026-12-03): where its middle sits and how far
 *  it's turned (degrees clockwise seen from above). Unset means "put it in the pergola area / on the BBQ symbol". */
/** Designs are only in the 3D yard once the rep adds them (David 2026-12-03): no entry = not added. `auto` = added but not moved by
 *  hand, so it sits in the pergola area / on the BBQ symbol (`at` is ignored). `hidden` (older saves) = taken out. The quote is left as it is. */
/** Which 3D builder a shape on the drawing came from. */
export type DesignTag = "pergola" | "bbq" | "firepit";
export const isDesignTag = (v: unknown): v is DesignTag => v === "pergola" || v === "bbq" || v === "firepit";
export type ModelSpot = { kind: "pergola" | "bbq" | "firepit"; at: Pt; rot: number; hidden?: boolean; auto?: boolean };
/**
 * A picture put under the drawing to trace over (David 2026-12-09): a Moasure layout exported as a picture, a screenshot, a
 * plot plan. The picture itself is stored on the drawing row (SiteDrawing.traceData); this is where it sits.
 * `v` changes whenever a new picture is uploaded. `w`/`h` are its size in pixels; `x`/`y` its middle in grid feet;
 * `ftPerPx` its scale (set by "Scale image": drag along a known length and type it); `rot` degrees clockwise.
 */
export type TraceFit = { v: string; w: number; h: number; x: number; y: number; ftPerPx: number; rot: number; opacity: number; locked?: boolean; hidden?: boolean };
export type DrawingData = { center: Pt; zoom: number; shapes: Shape[]; satellite?: boolean; origin?: Pt; sat?: SatFit; models?: ModelSpot[]; trace?: TraceFit };

/** Cleans a saved TraceFit (null when it isn't one). */
export function cleanTrace(raw: unknown): TraceFit | null {
  const t = raw as Partial<TraceFit> | null;
  const n = (v: unknown, lo: number, hi: number) => (typeof v === "number" && Number.isFinite(v) ? Math.min(hi, Math.max(lo, v)) : null);
  if (!t || typeof t !== "object" || typeof t.v !== "string" || !/^[a-z0-9]{1,20}$/i.test(t.v)) return null;
  const w = n(t.w, 1, 20000), h = n(t.h, 1, 20000), x = n(t.x, -1e5, 1e5), y = n(t.y, -1e5, 1e5), f = n(t.ftPerPx, 1e-5, 100);
  if (w === null || h === null || x === null || y === null || f === null) return null;
  return { v: t.v, w, h, x, y, ftPerPx: f, rot: ((n(t.rot, -1e4, 1e4) ?? 0) % 360 + 540) % 360 - 180, opacity: n(t.opacity, 0.1, 1) ?? 0.6,
    ...(t.locked === true ? { locked: true } : {}), ...(t.hidden === true ? { hidden: true } : {}) };
}

/** Colours for lines (bottom bar › Line). */
export const LINE_COLORS: { key: string; label: string; color: string }[] = [
  { key: "red", label: "Red", color: "#dc2626" }, { key: "yellow", label: "Yellow", color: "#eab308" }, { key: "blue", label: "Blue", color: "#2563eb" },
  { key: "green", label: "Green", color: "#16a34a" }, { key: "orange", label: "Orange", color: "#ea580c" }, { key: "black", label: "Black", color: "#111827" },
  { key: "pink", label: "Pink", color: "#ec4899" },
];
/** Dash pattern for a line look, in screen pixels for a line about `w` pixels wide. */
export const dashArray = (dash: Shape["dash"], w: number) => (dash === "dashed" ? [w * 4, w * 2.5] : dash === "dotted" ? [0.1, w * 2.4] : null);
export const isDash = (v: unknown): v is NonNullable<Shape["dash"]> => v === "dashed" || v === "dotted" || v === "brick";
/** "Paver border" look (David 2026-12-03): a thin band of bricks. Drawn as three strokes on the same path, in screen pixels
 *  for a line about `w` pixels wide: the outline, the lighter brick face inside it, then the joints across it. */
export function brickStrokes(color: string, w: number): { color: string; width: number; dash?: number[]; alpha?: number }[] {
  const band = Math.max(7, w * 2.2), brick = band * 1.8;
  return [{ color, width: band }, { color: "#ffffff", width: band - 2.4 }, { color, width: band - 2.4, alpha: 0.28 }, { color, width: band, dash: [1.4, brick - 1.4] }];
}
/** A price book item's line look on drawings (Settings › Drawing shapes › Line looks). */
export type LineLook = { color?: string | null; dash?: Shape["dash"] };
export function cleanLook(v: unknown): LineLook | null {
  const r = (v ?? {}) as LineLook;
  const color = typeof r.color === "string" && /^#[0-9a-f]{6}$/i.test(r.color) ? r.color : null, dash = isDash(r.dash) ? r.dash : null;
  return color || dash ? { color, dash } : null;
}
/** Turf comes in rolls this wide (feet). Turf products draw as a roll whose width reps can't change. */
export const ROLL_FT = 15;

/** A custom shape from Settings › Drawing shapes (an outdoor kitchen, a fire pit…), drawn in feet around its middle. */
export type SymbolPart = { kind: ShapeKind; pts: [number, number][]; category: string; label?: string; color?: string | null; dash?: Shape["dash"] };
export type DrawSymbol = { id: string; name: string; w: number; h: number; parts: SymbolPart[];
  /** Shapes library (Settings › Drawing shapes): the group it's listed under, whether it's left out, and whether it goes
   *  down as loose outlines the rep can fill (else one piece) */
  group?: string | null; hideInLibrary?: boolean; asOutlines?: boolean };

export type Category = { key: string; kind: ShapeKind; label: string; color: string; words: string[] };
/** The shape types reps pick from. `words` find matching price book items when no default items are saved. */
export const CATEGORIES: Category[] = [
  // Drawn first and filled later (ArcSite style): Straight, Pen and Box make these, then the rep taps one to fill it.
  { key: "outline", kind: "area", label: "Outline (not filled yet)", color: "#f8fafc", words: [] },
  { key: "line_outline", kind: "line", label: "Line (not set yet)", color: "#f8fafc", words: [] },
  { key: "turf", kind: "area", label: "Turf", color: "#16a34a", words: ["turf", "grass", "synthetic"] },
  { key: "putting_green", kind: "area", label: "Putting green", color: "#65a30d", words: ["putting"] },
  { key: "pavers", kind: "area", label: "Pavers", color: "#ea580c", words: ["paver"] },
  { key: "concrete", kind: "area", label: "Concrete", color: "#64748b", words: ["concrete", "slab"] },
  { key: "gravel", kind: "area", label: "Rock / gravel", color: "#a16207", words: ["rock", "gravel", "granite", "decomposed"] },
  { key: "planter", kind: "area", label: "Planter / landscape", color: "#15803d", words: ["plant", "landscap", "mulch"] },
  { key: "pergola", kind: "area", label: "Pergola", color: "#7c3aed", words: ["pergola", "shade", "cover"] },
  { key: "demo", kind: "area", label: "Demo / removal", color: "#dc2626", words: ["demo", "remov", "haul"] },
  { key: "cutout", kind: "area", label: "Cutout (pool, existing)", color: "#0ea5e9", words: [] },
  { key: "area_other", kind: "area", label: "Other area", color: "#db2777", words: [] },
  { key: "reference", kind: "area", label: "Property outline (not priced)", color: "#e2e8f0", words: [] },
  // Outline the house and View in 3D builds its walls and roof (David 2026-12-03)
  { key: "house", kind: "area", label: "House (not priced)", color: "#9ca3af", words: [] },
  // A covered patio (David 2026-12-06): a roof on posts, no walls. Flat or matching the house pitch (Shape.roof).
  { key: "patio", kind: "area", label: "Covered patio (not priced)", color: "#a8a29e", words: [] },
  { key: "curbing", kind: "line", label: "Curbing / edging", color: "#f59e0b", words: ["curb", "edg", "bender", "border"] },
  { key: "wall", kind: "line", label: "Wall / seat wall", color: "#78716c", words: ["wall", "block"] },
  { key: "fence", kind: "line", label: "Fence", color: "#0f766e", words: ["fence"] },
  { key: "drip", kind: "line", label: "Irrigation / drip", color: "#2563eb", words: ["drip", "irrigat", "sprinkler"] },
  { key: "line_other", kind: "line", label: "Other line", color: "#be185d", words: [] },
  { key: "reference_line", kind: "line", label: "Reference line (not priced)", color: "#e2e8f0", words: [] },
  { key: "structure", kind: "line", label: "Wall (house, not priced)", color: "#4b5563", words: [] },
  // Doors placed on the house walls with the Doors tool; View in 3D puts them in the wall (David 2026-12-05)
  { key: "door", kind: "line", label: "Door (house, not priced)", color: "#0369a1", words: [] },
  { key: "dimension", kind: "line", label: "Dimension (not priced)", color: "#1d4ed8", words: [] },
  { key: "tree", kind: "count", label: "Tree / plant", color: "#22c55e", words: ["tree", "plant", "shrub"] },
  { key: "light", kind: "count", label: "Light", color: "#facc15", words: ["light", "lamp"] },
  // Footprints the Outdoor kitchen / Fire pit builders place on the drawing (priced by the builder, not the drawing)
  { key: "kitchen3d", kind: "area", label: "Outdoor kitchen / fire pit (3D builder)", color: "#c2410c", words: [] },
  { key: "feature", kind: "count", label: "Fire pit / BBQ / feature", color: "#f97316", words: ["fire", "bbq", "island", "kitchen", "fountain"] },
  { key: "count_other", kind: "count", label: "Other item", color: "#a855f7", words: [] },
  // Objects from the Shapes library (patio set, car, shed…, David 2026-12-10): on the drawing to show the yard, never priced
  { key: "object", kind: "count", label: "Object (not priced)", color: "#64748b", words: [] },
  { key: "text", kind: "text", label: "Text", color: "#0f172a", words: [] },
];
export const categoryOf = (key: string) => CATEGORIES.find((c) => c.key === key) ?? CATEGORIES.find((c) => c.key === "area_other")!;
/** Outlines that are only there to draw on top of (a Moasure property outline): never priced. */
export const isReference = (category: string) => category === "reference" || category === "house" || category === "patio" || category === "reference_line" || category === "cutout" || category === "text" || category === "structure" || category === "door" || category === "dimension" || category === "kitchen3d" || category === "object" || isOutline(category);
/** How wide a symbol is drawn when the rep hasn't sized it (feet). */
export const symbolFt = (s: Pick<Shape, "category" | "size">) => s.size && s.size > 0 ? s.size : s.category === "tree" ? 5 : s.category === "feature" ? 4 : s.category === "light" ? 1.5 : 2;
/** Drawn but not filled with a type yet. */
export const isOutline = (category: string) => category === "outline" || category === "line_outline";
export const UNIT_OF: Record<ShapeKind, string> = { area: "sq ft", line: "ft", count: "", text: "" };

const FT_PER_M = 3.280839895;
const R = 6378137;
/** Flat x/y in metres around a reference latitude: plenty accurate across a yard. */
function project(points: Pt[], lat0: number) {
  // Relative to the first point, so the numbers stay small (big ones lose precision in the area and centre sums).
  const k = Math.cos((lat0 * Math.PI) / 180), [la, ln] = points[0] ?? [0, 0];
  return points.map(([lat, lng]) => [((lng - ln) * Math.PI / 180) * R * k, ((lat - la) * Math.PI / 180) * R] as [number, number]);
}
const refLat = (pts: Pt[]) => (pts.length ? pts.reduce((s, p) => s + p[0], 0) / pts.length : 0);

/** Length in feet of a path (closed adds the last edge back to the start). */
export function lengthFt(points: Pt[], closed = false) {
  if (points.length < 2) return 0;
  const xy = project(points, refLat(points));
  let m = 0;
  for (let i = 1; i < xy.length; i++) m += Math.hypot(xy[i][0] - xy[i - 1][0], xy[i][1] - xy[i - 1][1]);
  if (closed && xy.length > 2) m += Math.hypot(xy[0][0] - xy[xy.length - 1][0], xy[0][1] - xy[xy.length - 1][1]);
  return m * FT_PER_M;
}
export const edgeFt = (a: Pt, b: Pt) => lengthFt([a, b]);

/** Area in square feet (shoelace formula on the flat projection). */
export function areaSqFt(points: Pt[]) {
  if (points.length < 3) return 0;
  const xy = project(points, refLat(points));
  let s = 0;
  for (let i = 0; i < xy.length; i++) { const [x1, y1] = xy[i], [x2, y2] = xy[(i + 1) % xy.length]; s += x1 * y2 - x2 * y1; }
  return Math.abs(s / 2) * FT_PER_M * FT_PER_M;
}

/** The shape's own measurement from the map (before cutouts or the rep's override). */
export function rawMeasure(s: Shape) {
  return s.kind === "area" ? areaSqFt(s.points) : s.kind === "line" ? lengthFt(s.points) : s.kind === "count" ? s.points.length : 0;
}

// ───────────── Areas drawn on top of other areas (David 2026-12-06) ─────────────
/**
 * Pavers drawn inside a turf area aren't turf: the turf is only installed around them. So a ground area (turf, pavers, rock…)
 * only counts the part of it nothing else covers. "On top" is the same as on screen: a higher layer (Bring to Front), or on
 * the same layer the smaller area. What covers: other ground areas and cutouts (pool). Pergolas, demo, outlines, the house
 * and 3D builder footprints never take anything out (pavers still go under a pergola). A cutout set to "subtract from" an
 * area keeps the old rule (its whole size comes off that area) and isn't counted twice.
 */
const GROUND = new Set(["turf", "putting_green", "pavers", "concrete", "gravel", "planter", "area_other"]);
/** A ground area: loses the parts of it that other areas cover. */
export const isGround = (s: Pick<Shape, "kind" | "category">) => s.kind === "area" && GROUND.has(s.category);
/** Areas that lose what's drawn inside / on top of them: ground areas, and outlines given just a fill colour or texture. */
const isHost = (s: Shape) => isGround(s) || (s.kind === "area" && isOutline(s.category) && !!s.fill);
/**
 * What takes a piece out of the area under it: other ground areas, cutouts (pool), the house, and closed outlines drawn
 * inside it that haven't been filled yet (David 2026-12-09): a rectangle drawn inside a turf rectangle is its own section,
 * so the turf goes around it, on screen and in the quote, whether or not it gets a product later.
 */
const covers = (c: Shape) => c.kind === "area" && c.points.length >= 3
  && (GROUND.has(c.category) || isOutline(c.category) || c.category === "house" || (c.category === "cutout" && !c.subtractFrom));
const bbox = (pts: Pt[]) => { const la = pts.map((p) => p[0]), ln = pts.map((p) => p[1]); return [Math.min(...la), Math.max(...la), Math.min(...ln), Math.max(...ln)]; };
/** The areas drawn on top of `s` that take part of it away (they overlap its box; the exact overlap is worked out after). */
export function coversOf(s: Shape, shapes: Shape[]): Shape[] {
  if (!isHost(s) || s.points.length < 3) return [];
  const a = areaSqFt(s.points), z = s.z ?? 0, [la0, la1, ln0, ln1] = bbox(s.points);
  return shapes.filter((c) => {
    if (c.id === s.id || !covers(c) || c.subtractFrom === s.id) return false;
    const cz = c.z ?? 0;
    if (!(cz > z || (cz === z && areaSqFt(c.points) < a - 1e-6))) return false;
    const [b0, b1, b2, b3] = bbox(c.points);
    return b1 > la0 && b0 < la1 && b3 > ln0 && b2 < ln1;
  });
}
type XYs = [number, number][];
/** Flat feet, all in `s`'s own frame (the same one turfRolls uses), so shapes can be cut out of each other. */
function feetIn(points: Pt[], ref: Pt[]): XYs {
  const lat0 = refLat(ref), k = Math.cos((lat0 * Math.PI) / 180), [la, ln] = ref[0] ?? [0, 0];
  return points.map(([lat, lng]) => [((lng - ln) * Math.PI / 180) * R * k * FT_PER_M, ((lat - la) * Math.PI / 180) * R * FT_PER_M] as [number, number]);
}
const ringArea = (r: XYs) => { let t = 0; for (let i = 0; i < r.length; i++) { const [x1, y1] = r[i], [x2, y2] = r[(i + 1) % r.length]; t += x1 * y2 - x2 * y1; } return Math.abs(t / 2); };
/** Square feet of a polygon-clipping result (outer rings minus their holes). */
export const multiAreaFt = (mp: polygonClipping.MultiPolygon) => mp.reduce((t, poly) => t + poly.reduce((u, r, i) => u + (i ? -1 : 1) * ringArea(r as XYs), 0), 0);
/** `ring` with `holes` cut out of it (all in the same flat frame). Null when it can't be worked out (the caller keeps the whole area). */
export function cutOut(ring: XYs, holes: XYs[]): polygonClipping.MultiPolygon | null {
  if (!holes.length) return [[ring]];
  try { return polygonClipping.difference([ring], ...holes.map((h) => [h] as polygonClipping.Polygon)); } catch { return null; }
}
/** Square feet of `s` that areas drawn on top of it cover. */
export function coveredSqFt(s: Shape, shapes: Shape[]) {
  const cs = coversOf(s, shapes);
  if (!cs.length) return 0;
  const ring = feetIn(s.points, s.points), net = cutOut(ring, cs.map((c) => feetIn(c.points, s.points)));
  return net ? Math.max(0, ringArea(ring) - multiAreaFt(net)) : 0;
}
/** The areas on top of `s`, in the same flat feet frame turfRolls(s) works in (for cutting turf rolls around them). */
export const coverHolesFt = (s: Shape, shapes: Shape[]): XYs[] => coversOf(s, shapes).map((c) => feetIn(c.points, s.points));

export type Measured = { measure: number; perimeter: number; mapped: number; cutouts: number; covered: number };
/** Every shape's numbers: an area loses the square feet of cutouts set to subtract from it and of the areas drawn on top of it;
 *  the rep's override wins over the map. */
export function measureAll(shapes: Shape[]): Map<string, Measured> {
  const out = new Map<string, Measured>();
  for (const s of shapes) {
    const mapped = rawMeasure(s);
    const cutouts = s.kind === "area" ? shapes.filter((c) => c.subtractFrom === s.id && c.id !== s.id && c.kind === "area").reduce((t, c) => t + (c.override ?? areaSqFt(c.points)), 0) : 0;
    const overridden = s.override != null && s.override >= 0;
    const covered = overridden ? 0 : coveredSqFt(s, shapes);
    const base = overridden ? s.override! : Math.max(0, mapped - cutouts - covered);
    out.set(s.id, { measure: base, perimeter: s.kind === "area" ? lengthFt(s.points, true) : 0, mapped, cutouts, covered });
  }
  return out;
}

/** Quantity for one item on one shape. Square and linear feet round up to whole feet; counts stay whole. */
export function itemQty(item: ShapeItem, m: Measured, tons: boolean | number = false) {
  const f = Number.isFinite(item.factor) ? item.factor : 1;
  if (item.basis === "fixed") return Math.max(0, Math.round(f * 100) / 100);
  const base = item.basis === "perimeter" ? m.perimeter : m.measure;
  // gravel sold by the ton: 1 ton per 110 sq ft (left unrounded so a quote's shapes add up first, then round up once)
  // (or any "1 per X" rule set in the price book, e.g. 1 pallet per 100 sq ft)
  if (tons) return Math.max(0, Math.round(((base * f) / (tons === true ? SQFT_PER_TON : tons)) * 100) / 100);
  // A hair over a whole foot (the map's rounding) isn't another foot: 125.0001 sq ft is 125.
  const v = base * f;
  return Math.max(0, Math.ceil(v - Math.max(1e-6, v * 1e-4)));
}

/** Width × length of a pergola area: the smallest rectangle around it, for the 3D pergola designer. */
export function footprintFt(points: Pt[]) {
  if (points.length < 3) return null;
  const xy = project(points, refLat(points));
  let best: { w: number; l: number; a: number } | null = null;
  for (let i = 0; i < xy.length; i++) {
    const [x1, y1] = xy[i], [x2, y2] = xy[(i + 1) % xy.length];
    const ang = Math.atan2(y2 - y1, x2 - x1), c = Math.cos(-ang), s = Math.sin(-ang);
    const rx = xy.map(([x, y]) => x * c - y * s), ry = xy.map(([x, y]) => x * s + y * c);
    const w = Math.max(...rx) - Math.min(...rx), l = Math.max(...ry) - Math.min(...ry);
    if (!best || w * l < best.a) best = { w, l, a: w * l };
  }
  if (!best) return null;
  const [a, b] = [best.w * FT_PER_M, best.l * FT_PER_M].sort((x, y) => x - y);
  return { width: Math.round(a * 10) / 10, length: Math.round(b * 10) / 10 };
}

/** Turns points around their middle by `deg` degrees clockwise (the size stays the same). */
export function rotatePoints(points: Pt[], deg: number): Pt[] {
  if (points.length < 2) return points;
  const lat0 = refLat(points), k = Math.cos((lat0 * Math.PI) / 180);
  const lats = points.map((p) => p[0]), lngs = points.map((p) => p[1]);
  const c: Pt = [(Math.min(...lats) + Math.max(...lats)) / 2, (Math.min(...lngs) + Math.max(...lngs)) / 2];
  const a = (-deg * Math.PI) / 180, cos = Math.cos(a), sin = Math.sin(a);
  return points.map(([lat, lng]) => {
    const x = (lng - c[1]) * k, y = lat - c[0];
    return [c[0] + x * sin + y * cos, c[1] + (x * cos - y * sin) / k] as Pt;
  });
}

/** Center of a shape's points, for its label. Areas use the polygon centroid. */
export function labelPoint(s: Shape): Pt | null {
  if (!s.points.length) return null;
  if (s.kind === "area" && s.points.length >= 3) {
    const lat0 = refLat(s.points);
    const xy = project(s.points, lat0);
    let a = 0, cx = 0, cy = 0;
    for (let i = 0; i < xy.length; i++) {
      const [x1, y1] = xy[i], [x2, y2] = xy[(i + 1) % xy.length], f = x1 * y2 - x2 * y1;
      a += f; cx += (x1 + x2) * f; cy += (y1 + y2) * f;
    }
    if (Math.abs(a) > 1e-9) {
      cx /= 3 * a; cy /= 3 * a;
      const k = Math.cos((lat0 * Math.PI) / 180);
      return [s.points[0][0] + (cy / R) * 180 / Math.PI, s.points[0][1] + (cx / (R * k)) * 180 / Math.PI];
    }
  }
  if (s.kind === "line" && s.points.length >= 2) {
    const mid = Math.floor((s.points.length - 1) / 2);
    const [a, b] = [s.points[mid], s.points[mid + 1]];
    // A third of the way along, so the name doesn't sit on the edge's length label (which is in the middle).
    return [a[0] + (b[0] - a[0]) * 0.3, a[1] + (b[1] - a[1]) * 0.3];
  }
  return [refLat(s.points), s.points.reduce((t, p) => t + p[1], 0) / s.points.length];
}

export const fmtMeasure = (n: number, kind: ShapeKind) =>
  kind === "text" ? "" : kind === "count" ? `${n}` : `${Math.round(n).toLocaleString("en-US")} ${UNIT_OF[kind]}`;

/** Compass direction of a side, in degrees from flat (0° = east-west), the way ArcSite shows a line's angle while drawing. */
export function angleDeg(a: Pt, b: Pt) {
  const [p, q] = project([a, b], (a[0] + b[0]) / 2);
  const d = (Math.atan2(q[1] - p[1], q[0] - p[0]) * 180) / Math.PI;
  return Math.round(((d % 180) + 180) % 180);
}

/** Flips points left to right around their middle (Mirror). */
export function mirrorPoints(points: Pt[]): Pt[] {
  if (!points.length) return points;
  const lngs = points.map((p) => p[1]), c = (Math.min(...lngs) + Math.max(...lngs)) / 2;
  return points.map(([lat, lng]) => [lat, 2 * c - lng] as Pt);
}

/** Moves points by a number of feet east and north (Duplicate puts the copy a little to the side). */
export function offsetPoints(points: Pt[], eastFt: number, northFt: number): Pt[] {
  if (!points.length) return points;
  const lat0 = refLat(points), k = Math.cos((lat0 * Math.PI) / 180);
  const dLat = ((northFt / FT_PER_M) / R) * 180 / Math.PI, dLng = ((eastFt / FT_PER_M) / (R * k)) * 180 / Math.PI;
  return points.map(([lat, lng]) => [lat + dLat, lng + dLng] as Pt);
}

/** Which shape type a price book item draws as (ArcSite style: pick the product, then draw it): sq ft items are areas,
 *  lin ft items are lines, everything else is a count. The type comes from the item's name and section. */
/** The putting green cup & flag kit (David 2026-12-06): a black and white checkered flag about 2 ft tall in 3D. */
export const isPuttingFlag = (name: string) => /flag/i.test(name) || (/\bcups?\b|\bhole\b/i.test(name) && /putting|\bputt\b|golf/i.test(name));
/** Names a putting green: "Putting green turf", "Artificial Turf- Happy Putt" (David 2026-12-15), "putts". Not "putty". */
export const isPuttName = (name: string) => /\bputt(ing|s)?\b/i.test(name);
export function categoryForProduct(p: DrawP): string {
  if (!p) return "area_other";
  // block wall items are priced per block but drawn as a wall line (David 2026-12-03)
  // fill dirt is priced per ton but drawn as an area (David 2026-12-15)
  const kind: ShapeKind = drawOf(p)?.rule === "blocks" ? "line" : p.unit === "SQFT" || isFillItem(p) ? "area" : p.unit === "LINFT" ? "line" : "count";
  const as = drawOf(p)?.as;
  if (!(as && CATEGORIES.some((c) => c.key === as && c.kind === kind)) && isFillItem(p)) return "planter";
  if (as && CATEGORIES.some((c) => c.key === as && c.kind === kind)) return as;
  // "Turf removal", "Grass haul off", "Paver demo": removal work, not the surface itself, even though the name says turf (David 2026-12-14)
  if (kind === "area" && REMOVAL_WORDS.test(p.name)) return "demo";
  const text = `${p.name} ${p.section ?? ""}`.toLowerCase();
  // "Putting green turf" is a putting green, not main turf (David 2026-12-06)
  if (kind === "area" && isPuttName(p.name)) return "putting_green";
  const hit = CATEGORIES.find((c) => c.kind === kind && c.words.some((w) => text.includes(w)));
  return hit?.key ?? `${kind === "area" ? "area" : kind}_other`;
}

/**
 * Fills stacked on one area (David 2026-12-11): ground prep filled first, then pavers or turf filled over it. Both stay priced,
 * and the one you'd see from above shows: finished surfaces (turf, putting green, pavers, concrete) over planters over rock,
 * and everything over prep / demo / other. A tie goes to the one filled last (it's put first on the shape).
 */
const SURFACE_RANK: Record<string, number> = { turf: 3, putting_green: 3, pavers: 3, concrete: 3, planter: 2, gravel: 1 };
export const surfaceRank = (category: string) => SURFACE_RANK[category] ?? 0;
const REMOVAL_WORDS = /demo|remov|haul|tear.?out|rip.?out/i;
/** Work done to the ground before the surface goes in: it always goes under, whatever section it's in ("Turf ground prep"). */
const PREP_WORDS = /prep|excavat|grading|compact|sub.?base|weed barrier/i;
/**
 * The type an item counts as when deciding which fill shows on top. Same as categoryForProduct, except ground prep is "prep"
 * (never on top) unless the price book says what it draws as. Fixes turf filled with ground prep or removal showing red hatch (2026-12-14).
 */
export function layerCategory(p: DrawP): string {
  if (p && !drawOf(p)?.as && PREP_WORDS.test(p.name)) return "prep";
  return categoryForProduct(p);
}
/** An area's items, the ones that show on top first (keeps the order inside each rank). `catOf` = the item's category, or null when unknown. */
export function topFirst<T extends { productId: string }>(items: T[], catOf: (productId: string) => string | null): T[] {
  const r = (it: T) => { const c = catOf(it.productId); return c ? surfaceRank(c) : 0; };
  return items.map((it, i) => ({ it, i, r: r(it) })).sort((a, b) => b.r - a.r || a.i - b.i).map((x) => x.it);
}

/** Cleans what the browser sends: keeps the shape of the data, drops anything else. */
export function cleanDrawing(raw: unknown): DrawingData {
  const r = (raw ?? {}) as Partial<DrawingData>;
  const num = (v: unknown, d: number) => (typeof v === "number" && Number.isFinite(v) ? v : d);
  const pt = (p: unknown): Pt | null => Array.isArray(p) && p.length === 2 && p.every((n) => typeof n === "number" && Number.isFinite(n)) && Math.abs(p[0]) <= 90 && Math.abs(p[1]) <= 180 ? [p[0], p[1]] : null;
  const str = (v: unknown, max: number) => (typeof v === "string" ? v.slice(0, max) : "");
  const shapes = (Array.isArray(r.shapes) ? r.shapes : []).slice(0, 300).flatMap((s): Shape[] => {
    if (!s || typeof s !== "object" || !["area", "line", "count", "text"].includes(s.kind)) return [];
    const points = (Array.isArray(s.points) ? s.points : []).slice(0, 500).map(pt).filter(Boolean) as Pt[];
    const items = (Array.isArray(s.items) ? s.items : []).slice(0, 30).flatMap((i): ShapeItem[] =>
      i && typeof i.productId === "string" && i.productId ? [{ productId: i.productId.slice(0, 40), basis: (["measure", "perimeter", "fixed"].includes(i.basis) ? i.basis : "measure") as Basis, factor: num(i.factor, 1), ...(i.fringe === true ? { fringe: true } : {}) }] : []);
    return [{ id: str(s.id, 40) || Math.random().toString(36).slice(2, 10), kind: s.kind, category: s.kind === "text" ? "text" : str(s.category, 40) || `${s.kind}_other`, label: str(s.label, s.kind === "text" ? 300 : 80),
      points, items, override: typeof s.override === "number" && Number.isFinite(s.override) && s.override >= 0 ? s.override : null,
      subtractFrom: typeof s.subtractFrom === "string" && s.subtractFrom ? s.subtractFrom.slice(0, 40) : null,
      pergolaDesignId: typeof s.pergolaDesignId === "string" ? s.pergolaDesignId.slice(0, 60) : null, ...(isDesignTag(s.design) ? { design: s.design } : {}),
      ...(typeof s.designIdx === "number" && Number.isInteger(s.designIdx) && s.designIdx > 0 && s.designIdx < 10 ? { designIdx: s.designIdx } : {}), notes: str(s.notes, 1000) || null,
      ...(s.dims === true ? { dims: true } : {}), ...(typeof s.size === "number" && Number.isFinite(s.size) && s.size > 0 && s.size <= 200 ? { size: s.size } : {}),
      ...(typeof s.color === "string" && /^#[0-9a-f]{6}$/i.test(s.color) ? { color: s.color } : {}), ...(isDash(s.dash) ? { dash: s.dash } : {}),
      ...(s.kind === "area" && typeof s.fill === "string" && FILL_KEY.test(s.fill) ? { fill: s.fill } : {}),
      ...(typeof s.z === "number" && Number.isFinite(s.z) && s.z !== 0 ? { z: Math.max(-1e4, Math.min(1e4, s.z)) } : {}),
      ...(s.lock && typeof s.lock.w === "number" && s.lock.w > 0 && s.lock.w <= 200 && (s.lock.e === 0 || s.lock.e === 1) ? { lock: { w: s.lock.w, e: s.lock.e } } : {}),
      ...(typeof s.rot === "number" && Number.isFinite(s.rot) && s.rot % 360 !== 0 ? { rot: ((s.rot % 360) + 360) % 360 } : {}),
      ...(s.from && typeof s.from === "object" && typeof s.from.category === "string" && CATEGORIES.some((c) => c.key === s.from?.category) ? { from: { category: s.from.category, label: str(s.from.label, 80) } } : {}),
      ...(typeof s.wallColor === "string" && WALL_COLORS.some((c) => c.key === s.wallColor) ? { wallColor: s.wallColor } : {}),
      ...(s.houseWall === true && s.category === "structure" ? { houseWall: true } : {}),
      ...(isDoorType(s.doorType) ? { doorType: s.doorType } : {}),
      ...(s.kind === "count" && isPlantModel(s.plant) ? { plant: s.plant } : {}),
      ...(s.roof === "flat" || s.roof === "pitch" ? { roof: s.roof } : {}),
      ...(s.stories === 2 && s.category === "house" ? { stories: 2 as const } : {}),
      ...(s.circle === true && s.kind === "area" ? { circle: true } : {}),
      ...((s.kind === "line" || s.kind === "area") && Array.isArray(s.arcPts) && s.arcPts.length ? (() => {
        const a = [...new Set((s.arcPts as unknown[]).filter((n): n is number => typeof n === "number" && Number.isInteger(n) && n > 0 && n < points.length))].sort((x, y) => x - y);
        return a.length ? { arcPts: a } : {};
      })() : {}),
      ...(s.kind === "count" && typeof s.sym === "string" && /^[\w:-]{1,60}$/.test(s.sym) ? { sym: s.sym } : {}),
      ...(Array.isArray(s.noPosts) && s.noPosts.length ? { noPosts: [...new Set((s.noPosts as unknown[]).filter((n): n is number => typeof n === "number" && Number.isInteger(n) && n >= 0 && n < 1000))].slice(0, 200) } : {}),
      ...(typeof s.wallH === "number" && Number.isFinite(s.wallH) && s.wallH > 0 && s.wallH <= 240 ? { wallH: Math.round(s.wallH * 100) / 100 } : {}),
      ...(s.stone && typeof s.stone === "object" && STONE_FACES.includes(s.stone.face) ? { stone: { face: s.stone.face, color: str(s.stone.color, 60) } } : {}),
      ...(s.cap === true && (s.kind === "line" || s.kind === "area") ? { cap: true } : {}),
      ...(s.cap === true && typeof s.capColor === "string" && TRAVERTINE_COLORS.some((c) => c.key === s.capColor) ? { capColor: s.capColor } : {}),
      ...(s.kind === "area" && typeof s.raise === "number" && Number.isFinite(s.raise) && s.raise > 0 && s.raise <= 120 ? { raise: Math.round(s.raise * 100) / 100 } : {}),
      ...(typeof s.rollTurn === "number" && Number.isFinite(s.rollTurn) && ((s.rollTurn % 360) + 360) % 360 !== 0 ? { rollTurn: Math.round((((s.rollTurn % 360) + 540) % 360 - 180) * 10) / 10 } : {}) }];
  });
  const models = (Array.isArray(r.models) ? r.models : []).flatMap((m): ModelSpot[] => {
    const at = m && (m.kind === "pergola" || m.kind === "bbq" || m.kind === "firepit") ? pt(m.at) : null;
    return at ? [{ kind: m.kind, at, rot: ((num(m.rot, 0) % 360) + 360) % 360, ...(m.hidden === true ? { hidden: true } : {}), ...(m.auto === true ? { auto: true } : {}) }] : [];
  }).filter((m, i, a) => a.findIndex((x) => x.kind === m.kind) === i);
  const sat = r.sat && typeof r.sat === "object" ? { rot: num(r.sat.rot, 0) % 360, scale: Math.min(5, Math.max(0.2, num(r.sat.scale, 1))), dx: Math.max(-1e5, Math.min(1e5, num(r.sat.dx, 0))), dy: Math.max(-1e5, Math.min(1e5, num(r.sat.dy, 0))) } : null;
  return { center: pt(r.center) ?? [33.3, -111.84], zoom: Math.min(23, Math.max(3, num(r.zoom, 20))), shapes, satellite: r.satellite !== false, ...(pt(r.origin) ? { origin: pt(r.origin)! } : {}),
    ...(sat && (sat.rot || sat.scale !== 1 || sat.dx || sat.dy) ? { sat } : {}), ...(models.length ? { models } : {}),
    ...(cleanTrace(r.trace) ? { trace: cleanTrace(r.trace)! } : {}) };
}

/**
 * Every quote made from a drawing carries Operations & Logistics (David, 2026-12-03): the price book item whose name
 * says "operations & logistics", once, unless the drawing already has it. With no such item, a plain line at the
 * price Jobber had for it.
 */
export const OPS_ITEM = /operations\s*(?:&|and|\+)\s*logistics/i;
export const OPS_FALLBACK = { name: "Operations & Logistics Support", price: 475,
  description: "Covers the coordination required to deliver your project smoothly, including scheduling, logistics, vendor management, material handling, and quality oversight." };

/**
 * Gravel is priced by the ton (David, 2026-12-03): every 110 sq ft of area filled is 1 ton of gravel install.
 * Applies to gravel price book items that aren't priced per sq ft or lin ft (not removal/demo/haul-off).
 * A quote line adds up every shape's tons, then rounds up to a whole ton.
 */
export const SQFT_PER_TON = 110;
export function isTonItem(p: DrawP, kind?: ShapeKind) {
  return !!p && ruleOf(p) === "auto" && kind !== "line" && kind !== "count" && p.unit !== "SQFT" && p.unit !== "LINFT" && /gravel/i.test(p.name) && !/remov|demo|haul/i.test(p.name);
}
export const roundTons = (t: number) => Math.ceil(t - 1e-6);

/**
 * Fill dirt by the ton (David 2026-12-15): the rep fills an area (a planter) and sets how high it's filled (the area's
 * ⬆ height, Shape.raise). Volume = sq ft × height → cubic yards (÷ 27) → tons (× tons per cu yd, 1.3 unless the price book
 * says otherwise). A quote line adds up every shape's tons, then rounds up to a whole ton (plus any waste %).
 * Applies to items set to the "fill" rule, or named fill dirt / fill soil / topsoil and not priced per sq ft or lin ft.
 */
export const FILL_TONS_PER_YD = 1.3, FILL_IN_DEFAULT = 12;
const FILL_WORDS = /fill\s*(dirt|soil)|top\s*soil|dirt\s*fill|planter\s*(soil|mix)/i;
export function isFillItem(p: DrawP) {
  if (!p) return false;
  const r = drawOf(p)?.rule ?? "auto";
  return r === "fill" || (r === "auto" && p.unit !== "SQFT" && p.unit !== "LINFT" && p.unit !== "HOUR" && FILL_WORDS.test(p.name) && !/remov|demo|haul/i.test(p.name));
}
export const fillTonsPerYd = (p: DrawP) => drawOf(p)?.tonsPerYd ?? FILL_TONS_PER_YD;
/** How high an area is filled, in inches: the height the rep set on it, else the price book's default (12") */
export const fillDepthIn = (s: Pick<Shape, "raise"> | null | undefined, p: DrawP) => (s?.raise && s.raise > 0 ? s.raise : drawOf(p)?.fillIn ?? FILL_IN_DEFAULT);
/** Cubic yards and tons for sq ft filled this many inches high */
export function fillAmount(sqft: number, depthIn: number, tonsPerYd: number) {
  const cuYd = (sqft * (depthIn / 12)) / 27;
  return { cuYd, tons: cuYd * tonsPerYd };
}
const n1 = (v: number) => (Math.round(v * 10) / 10).toLocaleString("en-US");
/** "9 tons · 120 sq ft × 18" high = 6.7 cu yd × 1.3 tons/cu yd = 8.7 tons" */
export function fillNote(f: { sqft: number; cuYd: number; tons: number; depths: number[]; tonsPerYd: number }, qty?: number) {
  const ds = [...new Set(f.depths)], h = ds.length === 1 ? ` × ${FT_IN(ds[0])} high` : " (different heights)";
  // the tons go first: purchase orders read the first number of a line's note
  return `${qty !== undefined ? `${qty.toLocaleString("en-US")} ton${qty === 1 ? "" : "s"} · ` : ""}${Math.round(f.sqft).toLocaleString("en-US")} sq ft${h} = ${n1(f.cuYd)} cu yd × ${f.tonsPerYd} tons/cu yd = ${n1(f.tons)} tons`;
}


// ───────────── Turf rolls (David, 2026-12-03) ─────────────
/**
 * Turf comes in 15 ft wide rolls, cut to any whole-foot length up to 100 ft. The blades are directional, so every roll in
 * an area runs the same way. An area is covered by side-by-side 15 ft strips; each strip is as long as the area is at its
 * widest point inside that strip, rounded up to the foot (a strip over 100 ft is two rolls).
 */
export const ROLL_WIDTH_FT = 15;
export const ROLL_MAX_FT = 100;
export type TurfRolls = {
  /** Roll lengths in feet, strip by strip (a strip over 100 ft shows as more than one roll) */
  rolls: number[];
  /** Square feet of turf bought: 15 × the roll lengths */
  bought: number;
  /** The way the rolls run (radians, in the frame the points were given in), the start corner and the strips' offsets across */
  angle: number; strips: { from: number; to: number; x0: number; x1: number }[]; // `to` stops at the area's edge (the last roll is trimmed)
  /** Roll width in feet (15 unless the price book says otherwise) */
  width: number;
};
export type RollSpec = { w: number; max: number };
/** Rolls for an area given in feet (any flat frame). `turn` 90 lays them across the longest side instead of along it. */
export function turfRollsXY(xy: [number, number][], turn = 0, spec: RollSpec = { w: ROLL_WIDTH_FT, max: ROLL_MAX_FT }, holes: [number, number][][] = []): TurfRolls | null {
  const W = spec.w > 0 ? spec.w : ROLL_WIDTH_FT, MAX = spec.max > 0 ? spec.max : ROLL_MAX_FT;
  if (xy.length < 3) return null;
  let best = 0, angle = 0;
  for (let i = 0; i < xy.length; i++) {
    const [x1, y1] = xy[i], [x2, y2] = xy[(i + 1) % xy.length], L = Math.hypot(x2 - x1, y2 - y1);
    if (L > best) { best = L; angle = Math.atan2(y2 - y1, x2 - x1); }
  }
  angle += (turn * Math.PI) / 180;
  const c = Math.cos(-angle), s = Math.sin(-angle);
  const p = xy.map(([x, y]) => [x * c - y * s, x * s + y * c] as [number, number]);
  const ys = p.map((q) => q[1]), y0 = Math.min(...ys), span = Math.max(...ys) - y0;
  const n = Math.max(1, Math.ceil(span / W - 1e-3));
  const strips: TurfRolls["strips"] = [], rolls: number[] = [];
  // Pavers (or anything else) drawn on top of the turf (David 2026-12-06): each strip only runs where there's turf left in it.
  // A strip the pavers cut right across is two rolls, one each side; a strip that still has turf on both sides of them stays one.
  const net = holes.length ? cutOut(p, holes.map((h) => h.map(([x, y]) => [x * c - y * s, x * s + y * c] as [number, number]))) : null;
  if (net) {
    for (let k = 0; k < n; k++) {
      const a = y0 + k * W, b = Math.min(y0 + (k + 1) * W, y0 + span);
      let pieces: polygonClipping.MultiPolygon = [];
      try { pieces = polygonClipping.intersection(net, [[[-1e6, a], [1e6, a], [1e6, b], [-1e6, b]]]); } catch { pieces = []; }
      const runs = pieces.filter((pc) => multiAreaFt([pc]) > 0.05).map((pc) => { const xs = pc[0].map((q) => q[0]); return [Math.min(...xs), Math.max(...xs)] as [number, number]; }).sort((u, v) => u[0] - v[0]);
      const merged: [number, number][] = [];
      for (const r of runs) { const last = merged[merged.length - 1]; if (last && r[0] <= last[1] + 1e-6) last[1] = Math.max(last[1], r[1]); else merged.push([...r]); }
      for (const [x0, x1] of merged) {
        const len = Math.ceil(x1 - x0 - 1e-3);
        if (len <= 0) continue;
        strips.push({ from: a, to: b, x0, x1: x0 + len });
        for (let left = len; left > 0; left -= MAX) rolls.push(Math.min(MAX, left));
      }
    }
    return { rolls, bought: rolls.reduce((t, l) => t + l * W, 0), angle, strips, width: W };
  }
  for (let k = 0; k < n; k++) {
    const a = y0 + k * W, b = Math.min(y0 + (k + 1) * W, y0 + span);
    // the area's x extent inside this band: corners in the band, and where sides cross the band's two edges
    const xsIn: number[] = [];
    for (let i = 0; i < p.length; i++) {
      const [x1, y1] = p[i], [x2, y2] = p[(i + 1) % p.length];
      if (y1 >= a - 1e-9 && y1 <= b + 1e-9) xsIn.push(x1);
      for (const yy of [a, b]) if ((y1 - yy) * (y2 - yy) < 0) xsIn.push(x1 + ((yy - y1) / (y2 - y1)) * (x2 - x1));
    }
    if (!xsIn.length) continue;
    const x0 = Math.min(...xsIn), x1 = Math.max(...xsIn), len = Math.ceil(x1 - x0 - 1e-3);
    if (len <= 0) continue;
    strips.push({ from: a, to: b, x0, x1: x0 + len });
    for (let left = len; left > 0; left -= MAX) rolls.push(Math.min(MAX, left));
  }
  return { rolls, bought: rolls.reduce((t, l) => t + l * W, 0), angle, strips, width: W };
}
/** Rolls for a drawn area (lat/lng points). Pass the drawing's shapes to cut the rolls around pavers drawn on top of the turf. */
export function turfRolls(s: Shape, spec?: RollSpec, shapes?: Shape[]): TurfRolls | null {
  if (s.kind !== "area" || s.points.length < 3) return null;
  const xy = project(s.points, refLat(s.points)).map(([x, y]) => [x * FT_PER_M, y * FT_PER_M] as [number, number]);
  return turfRollsXY(xy, s.rollTurn ?? 0, spec, shapes && s.override == null ? coverHolesFt(s, shapes) : []);
}
/** Price book items that are turf sold by the roll (not removal, infill, seaming or other turf supplies). */
export function isTurfItem(p: DrawP) {
  if (!p || p.unit !== "SQFT") return false;
  const rule = ruleOf(p);
  if (rule === "rolls") return true;
  if (rule !== "auto") return false;
  const t = `${p.name} ${p.section ?? ""}`;
  return (/turf|putting green|artificial grass|synthetic grass/i.test(t) || isPuttName(t)) && !/install|labor|labour|remov|demo|haul|infill|seam|glue|nail|staple|edging|weed|base|sand|deodor|maint|repair|clean/i.test(p.name);
}
/** The turf installation (labor) item: charged on the installed area, folded into the turf's line. */
export function isTurfInstall(p: { name: string; unit: string; section?: string | null } | null | undefined) {
  if (!p || p.unit !== "SQFT") return false;
  return /turf|putting green|artificial grass|synthetic grass/i.test(`${p.name} ${p.section ?? ""}`) && /install|labor|labour/i.test(p.name) && !/remov|demo|haul/i.test(p.name);
}
/**
 * One turf line, two rates (David 2026-12-03): labor on the installed (drawn) area plus the turf itself on the full
 * roll footage bought. The line's quantity is the installed area; its price per sq ft carries both.
 */
export function turfLinePrice(installed: number, bought: number, turf: { price: number; cost: number }, install: { price: number; cost: number } | null) {
  if (installed <= 0) return { unitPrice: turf.price, unitCost: turf.cost };
  const r = (n: number) => Math.round(n * 100) / 100;
  return { unitPrice: r(((install?.price ?? 0) * installed + turf.price * bought) / installed), unitCost: r(((install?.cost ?? 0) * installed + turf.cost * bought) / installed) };
}
/** "3 rolls 15' wide: 46', 46', 12'" */
export function rollsText(rolls: number[], width = ROLL_WIDTH_FT) {
  if (!rolls.length) return "";
  const counts = new Map<number, number>();
  for (const l of rolls) counts.set(l, (counts.get(l) ?? 0) + 1);
  const list = [...counts].sort((a, b) => b[0] - a[0]).map(([l, n]) => (n > 1 ? `${n} × ${l}'` : `${l}'`)).join(", ");
  return `${rolls.length} roll${rolls.length === 1 ? "" : "s"} ${width}' wide: ${list} (${(rolls.reduce((t, l) => t + l, 0) * width).toLocaleString("en-US")} sq ft of turf)`;
}

// ───────────── Fill colours & textures (David 2026-12-03, Settings › Drawing shapes) ─────────────
/** What the Fill tool offers: a plain colour, a built-in pattern, or an uploaded picture (a small data URL, `ft` feet across). */
export type DrawFill = { id: string; name: string; color?: string | null; pattern?: string | null; img?: string | null; ft?: number | null };
export const FILL_KEY = /^(#[0-9a-f]{6}|p:[a-z_]{1,30}|f:[a-z0-9]{1,24})$/i;
/** The key a shape stores for a fill */
export const fillKey = (f: DrawFill) => (f.img ? `f:${f.id}` : f.pattern ? `p:${f.pattern}` : f.color ?? "");
/** Paver colours (David 2026-12-03). Each is a built-in pattern ("p:<key>") for areas and a line colour for "Pavers"
 *  border lines; the 3D view uses the same pattern. All are laid in the pattern David picked 2026-12-24 (6x6 squares and
 *  6x9 rectangles, repeating every 2 ft): 12 ft square seamless tiles in public/pavers/pavers-*.jpg. Tan blend's colours come
 *  from David's photo of a real patio; the Phoenix Paver blends (Slate, Tierra Norte, Territorial, Native, Black) and Gray
 *  keep the colours of their earlier swatch tiles. Black is for borders only. */
export const PAVER_COLORS: { key: string; name: string; line: string; photo?: string; /** Only for paver border lines, never a whole area (Black, David 2026-12-03) */ borderOnly?: boolean; mortar?: string; lo?: [number, number, number]; hi?: [number, number, number] }[] = [
  { key: "pavers", name: "Tan blend", line: "#7c2d12", photo: "/pavers/pavers-tan.jpg" },
  { key: "pavers_gray", name: "Gray", line: "#6b7280", photo: "/pavers/pavers-gray.jpg" },
  { key: "pavers_slate", name: "Slate", line: "#374151", photo: "/pavers/pavers-slate.jpg" },
  { key: "pavers_tierra_norte", name: "Tierra Norte", line: "#c2410c", photo: "/pavers/pavers-tierra-norte.jpg" },
  { key: "pavers_territorial", name: "Territorial", line: "#78350f", photo: "/pavers/pavers-territorial.jpg" },
  { key: "pavers_native", name: "Native", line: "#7f1d1d", photo: "/pavers/pavers-native.jpg" },
  { key: "pavers_black", name: "Black", line: "#111827", photo: "/pavers/pavers-black.jpg", borderOnly: true },
];
/** Travertine colours (David 2026-12-15) for "Premium travertine install": Ivory, Silver, Walnut and Dark Noche, each a
 *  12 ft seamless French-pattern tile (public/pavers/travertine-*.jpg) cut from David's photos of the real stone.
 *  Same use as the paver colours: "p:<key>" fill on areas (drawing, quote picture, 3D), line colour on border lines. */
export const TRAVERTINE_COLORS: typeof PAVER_COLORS = [
  { key: "trav_ivory", name: "Ivory", line: "#d8cdbd", photo: "/pavers/travertine-ivory.jpg" },
  { key: "trav_silver", name: "Silver", line: "#9ca3af", photo: "/pavers/travertine-silver.jpg" },
  { key: "trav_walnut", name: "Walnut", line: "#8b7765", photo: "/pavers/travertine-walnut.jpg" },
  { key: "trav_dark_noche", name: "Dark Noche", line: "#a5825f", photo: "/pavers/travertine-dark-noche.jpg" },
];
/** Every stone colour (pavers + travertine) */
/** Every paver + travertine surface colour (named apart from the wall facing STONE_COLORS below, which #323 and #325 both used). */
export const SURFACE_COLORS = [...PAVER_COLORS, ...TRAVERTINE_COLORS];
export const isTravertineColor = (key: string | null | undefined) => !!key?.startsWith("trav_");
export const paverColor = (key: string | null | undefined) => SURFACE_COLORS.find((c) => c.key === key) ?? null;
/** The paver/travertine colour a shape shows: its own fill on areas, its line colour on border lines (null = not one) */
export function paverOf(s: Pick<Shape, "fill" | "color" | "kind">) {
  if (s.fill?.startsWith("p:")) return paverColor(s.fill.slice(2));
  return s.color ? SURFACE_COLORS.find((c) => c.line.toLowerCase() === s.color!.toLowerCase()) ?? null : null;
}
export const DEFAULT_FILLS: DrawFill[] = [
  { id: "grass", name: "Grass", pattern: "turf" }, { id: "concrete", name: "Concrete", pattern: "concrete" }, { id: "pavers", name: "Pavers", pattern: "pavers" }, { id: "pavers_gray", name: "Gray pavers", pattern: "pavers_gray" },
  { id: "rock", name: "Rock", pattern: "gravel" }, { id: "dirt", name: "Dirt / mulch", pattern: "planter" },
  { id: "water", name: "Water", color: "#38bdf8" }, { id: "green", name: "Green", color: "#16a34a" }, { id: "tan", name: "Tan", color: "#d6b98c" },
  { id: "gray", name: "Gray", color: "#94a3b8" }, { id: "red", name: "Red", color: "#dc2626" }, { id: "yellow", name: "Yellow", color: "#facc15" }, { id: "white", name: "White", color: "#ffffff" },
];
export function cleanFills(v: unknown): DrawFill[] {
  if (!Array.isArray(v)) return [];
  return v.slice(0, 40).flatMap((x): DrawFill[] => {
    if (!x || typeof x !== "object") return [];
    const r = x as Record<string, unknown>;
    const id = typeof r.id === "string" && /^[a-z0-9]{1,24}$/i.test(r.id) ? r.id : null, name = typeof r.name === "string" ? r.name.trim().slice(0, 40) : "";
    if (!id || !name) return [];
    const img = typeof r.img === "string" && /^data:image\/(png|jpeg|webp);base64,[a-z0-9+/=]+$/i.test(r.img) && r.img.length <= 400_000 ? r.img : null;
    const pattern = !img && typeof r.pattern === "string" && PATTERNS.some((p) => p.key === r.pattern) ? r.pattern : null;
    const color = !img && !pattern && typeof r.color === "string" && /^#[0-9a-f]{6}$/i.test(r.color) ? r.color : null;
    if (!img && !pattern && !color) return [];
    const ft = typeof r.ft === "number" && r.ft > 0 && r.ft <= 200 ? r.ft : null;
    return [{ id, name, color, pattern, img, ft: img ? ft ?? 4 : null }];
  });
}

// ───────────── Design tool settings per price book item (David 2026-12-03, Price book › Design tool) ─────────────
/** Built-in fill patterns a product can use on the drawing */
export const PATTERNS: { key: string; label: string }[] = [
  { key: "turf", label: "Turf" }, { key: "putting_green", label: "Putting green" }, { key: "pavers", label: "Pavers" }, { key: "concrete", label: "Concrete" },
  { key: "gravel", label: "Rock / gravel" }, { key: "planter", label: "Planter / mulch" }, { key: "pergola", label: "Pergola" }, { key: "demo", label: "Demo (red hatch)" },
  ...TRAVERTINE_COLORS.map((t) => ({ key: t.key, label: `${t.name} travertine` })),
];
export type QtyRule = "auto" | "measure" | "rolls" | "per" | "overage" | "blocks" | "fill";
/** The drawing tools a product can open with when it's picked (David 2026-12-03) */
export const START_TOOLS = [
  { key: "fill", label: "Fill Area - Pick Internal Point", kinds: ["area"] },
  { key: "rect", label: "Draw Area - Rectangle", kinds: ["area"] },
  { key: "circle", label: "Draw Area - Circle", kinds: ["area"] },
  { key: "lines", label: "Draw Polygon / Continuous Lines", kinds: ["area", "line"] },
  { key: "pen", label: "Draw Freehand", kinds: ["area", "line"] },
  { key: "arc", label: "Draw Arc", kinds: ["line"] },
  { key: "roll", label: "Turf - one 15 ft roll", kinds: ["area"] },
] as const;
export type StartTool = (typeof START_TOOLS)[number]["key"];
export type ProductDraw = {
  /** The drawing tool that opens when the item is picked; blank = worked out (turf fills, pipe is freehand…) */
  tool?: StartTool;
  /** Section in the design tool's product list (blank = the proposal section) */
  section?: string | null;
  /** Left out of the design tool's product list */
  hide?: boolean;
  /** What it is on the drawing (a CATEGORIES key, e.g. "pavers"); blank = worked out from the name */
  as?: string | null;
  /** Fill: null = its swatch picture, else the type's pattern; "none" = plain colour; or a PATTERNS key */
  pattern?: string | null;
  /** Plain fill colour (with pattern "none") */
  fill?: string | null;
  /** How the drawn amount becomes the quote quantity */
  rule?: QtyRule;
  /** rolls: roll width and longest roll (ft) */
  rollW?: number; rollMax?: number;
  /** per: 1 perUnit for every `per` sq ft (or ft), rounded perRound */
  per?: number; perUnit?: string; perRound?: "up" | "down" | "nearest";
  /** Extra % added for cuts and waste, and the smallest quantity sold */
  waste?: number; min?: number;
  /** Turf by the roll: installed price (and cost) per sq ft of drawn area for this item. Unset = the turf installation item's. */
  installPrice?: number; installCost?: number;
  /** "overage" (pavers, David 2026-12-03): % extra product bought on top of the installed area; labor is only on the installed area */
  over?: number;
  /** Pavers come by the pallet (David 2026-12-03): the product rounds up to whole pallets of this many sq ft (100, 112 or 120) */
  pallet?: number;
  /** "blocks" (block walls, David 2026-12-03): block length and height in inches (Easton/Weston: 12" long, 4" tall, 8" deep) */
  blockL?: number; blockH?: number;
  /** Footing under a block wall, $ per linear ft of wall (price and Ryze cost) */
  footPrice?: number; footCost?: number;
  /** Trees / plants (David 2026-12-06): the 3D model (and top-view symbol) it shows as. Unset = guessed from the name and size. */
  plant?: PlantModelKey;
  /** Out-of-town extra per unit (David 2026-12-09; per ft of wall for block walls). Unset = Settings' per sq ft / per ft amount; 0 = never goes up. src/lib/out-of-town.ts */
  townUp?: number;
  /** Stacked stone facing (David 2026-12-15): true offers it on this wall item, false never does; unset = offered when the
   *  name says CMU or masonry. Price / Ryze cost per sq ft of facing; unset = $65 (the BBQ builder's stone price) / $0. */
  stone?: boolean; stonePrice?: number; stoneCost?: number;
  /** Travertine cap (12" x 12", David 2026-12-15): price / Ryze cost per linear ft of wall (install + material). Unset = $20 / $0. */
  capPrice?: number; capCost?: number;
  /** "fill" (fill dirt, David 2026-12-15): tons per cubic yard (unset = 1.3) and the fill height in inches used when the rep hasn't
   *  set the area's height (unset = 12"). */
  tonsPerYd?: number; fillIn?: number;
};
type DrawP = { name: string; unit: string; section?: string | null; draw?: ProductDraw | null; drawing?: unknown } | null | undefined;
const HEX = /^#[0-9a-f]{6}$/i;
export function cleanProductDraw(v: unknown): ProductDraw | null {
  if (!v || typeof v !== "object") return null;
  const r = v as Record<string, unknown>, out: ProductDraw = {};
  const num = (x: unknown, lo: number, hi: number) => (typeof x === "number" && Number.isFinite(x) && x >= lo && x <= hi ? x : undefined);
  if (typeof r.section === "string" && r.section.trim()) out.section = r.section.trim().slice(0, 60);
  if (r.hide === true) out.hide = true;
  if (START_TOOLS.some((t) => t.key === r.tool)) out.tool = r.tool as StartTool;
  if (isPlantModel(r.plant)) out.plant = r.plant;
  if (typeof r.as === "string" && CATEGORIES.some((c) => c.key === r.as && !isReference(c.key) && c.kind !== "text")) out.as = r.as;
  if (r.pattern === "none" || PATTERNS.some((p) => p.key === r.pattern)) out.pattern = r.pattern as string;
  if (typeof r.fill === "string" && HEX.test(r.fill)) out.fill = r.fill;
  if (r.rule === "measure" || r.rule === "rolls" || r.rule === "per" || r.rule === "overage" || r.rule === "blocks" || r.rule === "fill") out.rule = r.rule;
  if (out.rule === "fill") {
    const t = num(r.tonsPerYd, 0.1, 5), h = num(r.fillIn, 1, 120);
    if (t !== undefined) out.tonsPerYd = t;
    if (h !== undefined) out.fillIn = h;
  }
  if (out.rule === "blocks") {
    out.blockL = num(r.blockL, 1, 120) ?? BLOCK_L_IN; out.blockH = num(r.blockH, 1, 48) ?? BLOCK_H_IN;
    const fp = num(r.footPrice, 0, 10000), fc = num(r.footCost, 0, 10000);
    if (fp !== undefined) out.footPrice = fp;
    if (fc !== undefined) out.footCost = fc;
  }
  // the % overage was dropped (David 2026-12-03): pavers round up to whole pallets instead
  if (out.rule === "overage") { const pl = num(r.pallet, 1, 10000); if (pl) out.pallet = pl; }
  if (out.rule === "rolls") { out.rollW = num(r.rollW, 1, 50) ?? ROLL_WIDTH_FT; out.rollMax = num(r.rollMax, 5, 500) ?? ROLL_MAX_FT; }
  if (out.rule === "per") {
    const per = num(r.per, 0.01, 100000);
    if (per) { out.per = per; out.perUnit = typeof r.perUnit === "string" && r.perUnit.trim() ? r.perUnit.trim().slice(0, 20) : "unit"; out.perRound = r.perRound === "down" || r.perRound === "nearest" ? r.perRound : "up"; }
    else delete out.rule;
  }
  const waste = num(r.waste, 0.01, 100), min = num(r.min, 0.01, 1000000);
  const ip = num(r.installPrice, 0, 100000), ic = num(r.installCost, 0, 100000);
  if (ip !== undefined) out.installPrice = ip;
  if (ic !== undefined) out.installCost = ic;
  if (waste) out.waste = waste;
  if (min) out.min = min;
  const tu = num(r.townUp, 0, 100000);
  if (tu !== undefined) out.townUp = tu;
  if (typeof r.stone === "boolean") out.stone = r.stone;
  const sp = num(r.stonePrice, 0, 10000), sc = num(r.stoneCost, 0, 10000);
  if (sp !== undefined) out.stonePrice = sp;
  if (sc !== undefined) out.stoneCost = sc;
  const cp = num(r.capPrice, 0, 10000), cc = num(r.capCost, 0, 10000);
  if (cp !== undefined) out.capPrice = cp;
  if (cc !== undefined) out.capCost = cc;
  return Object.keys(out).length ? out : null;
}
/** A product's design tool settings, whether it came from the browser (`draw`) or the database (`drawing`). */
export function drawOf(p: DrawP): ProductDraw | null {
  if (!p) return null;
  if (p.draw !== undefined) return p.draw;
  return p.drawing !== undefined ? cleanProductDraw(p.drawing) : null;
}
export const ruleOf = (p: DrawP): QtyRule => drawOf(p)?.rule ?? "auto";
/** The roll size for a turf-like item: 15 × 100 ft unless the price book says otherwise. */
export function rollSpec(p: DrawP): RollSpec {
  const d = drawOf(p);
  return { w: d?.rollW ?? ROLL_WIDTH_FT, max: d?.rollMax ?? ROLL_MAX_FT };
}
/**
 * Pavers (David 2026-12-03): one line, two rates. Labor on the installed (drawn) area; the product on the installed area
 * plus the overage % (10% unless set). The customer pays the overage on product only. Null when the item isn't set up this way.
 */
export function overOf(p: DrawP): number | null {
  const d = drawOf(p);
  return p && p.unit === "SQFT" && d?.rule === "overage" ? d.over ?? 0 : null;
}
/** Pallet size (sq ft per pallet) of an "installed + overage" item, or null when it's bought by the foot */
export function palletOf(p: DrawP): number | null {
  const d = drawOf(p);
  return overOf(p) !== null && d?.pallet ? d.pallet : null;
}
/** The pallet sizes pavers come in (David 2026-12-03) */
export const PALLET_SIZES = [100, 112, 120];
/** Square feet of product bought for an installed area: plus the overage %, rounded up to the foot, then up to whole pallets */
export const withOverage = (installed: number, pct: number, pallet?: number | null) => {
  const ft = Math.ceil(installed * (1 + pct / 100) - 1e-6);
  return pallet && ft > 0 ? Math.ceil(ft / pallet - 1e-9) * pallet : ft;
};
/** An installation (labor) item that goes with a product: sq ft, "install"/"labor" in its name, same kind of thing (Paver installation → pavers) */
export function isInstallFor(inst: (DrawP & { id?: string }) | undefined, prod: DrawP & { id?: string }) {
  if (!inst || !prod || inst.unit !== "SQFT" || (inst.id && inst.id === prod.id)) return false;
  return /install|labor|labour/i.test(inst.name) && !/remov|demo|haul/i.test(inst.name) && categoryForProduct(inst) === categoryForProduct(prod);
}
/** The price book's installation item for a product: the one sharing a word with it wins (Paver- Travertine Installation for a travertine
 *  paver), else a "standard" one, else the first. */
export function bestInstallFor<T extends DrawP & { id?: string }>(list: readonly T[], prod: DrawP & { id?: string }): T | undefined {
  const ws = (s: string) => s.toLowerCase().split(/[^a-z0-9]+/).filter((w) => w.length > 2 && !/^(paver|pavers|install|installation|labor|labour|and|the|sqft|per)$/.test(w));
  const mine = new Set(ws(prod!.name));
  const score = (x: T) => ws(x!.name).filter((w) => mine.has(w)).length * 2 + (/standard/i.test(x!.name) ? 1 : 0);
  return list.filter((x) => isInstallFor(x, prod)).sort((a, b) => score(b) - score(a))[0];
}
/** Turf's installed (labor) rate for this item, when the price book sets one on the item itself. */
export function ownInstall(p: DrawP): { price: number; cost: number } | null {
  const d = drawOf(p);
  return d?.installPrice !== undefined ? { price: d.installPrice, cost: d.installCost ?? 0 } : null;
}
/** "1 per X" items (gravel by the ton, or a price book rule): sq ft (or ft) per unit, its name and rounding. Null = as measured. */
export function perOf(p: DrawP, kind?: ShapeKind, s?: Pick<Shape, "raise"> | null): { per: number; unit: string; round: "up" | "down" | "nearest"; fill?: { depthIn: number; tonsPerYd: number } } | null {
  if (!p || kind === "count") return null;
  // fill dirt: sq ft per ton at this area's height (27 cu ft a yard)
  if (kind === "area" && isFillItem(p)) {
    const depthIn = fillDepthIn(s, p), tonsPerYd = fillTonsPerYd(p);
    return { per: 27 / ((depthIn / 12) * tonsPerYd), unit: "ton", round: "up", fill: { depthIn, tonsPerYd } };
  }
  const d = drawOf(p);
  if (d?.rule === "per" && d.per) return { per: d.per, unit: d.perUnit ?? "unit", round: d.perRound ?? "up" };
  return isTonItem(p, kind) ? { per: SQFT_PER_TON, unit: "ton", round: "up" } : null;
}
/** A quote line's quantity once every shape is added up: the per-unit rounding, the waste %, then the minimum. */
export function finishQty(p: DrawP, total: number, per: ReturnType<typeof perOf>) {
  const d = drawOf(p);
  let q = total * (1 + (d?.waste ?? 0) / 100);
  if (per) q = per.round === "down" ? Math.floor(q + 1e-6) : per.round === "nearest" ? Math.round(q) : Math.ceil(q - 1e-6);
  else if (d?.waste) q = Math.ceil(q - 1e-6);
  if (d?.min && q > 0 && q < d.min) q = d.min;
  return Math.round(q * 100) / 100;
}
/**
 * Block walls (David 2026-12-03, Easton / Weston stone): blocks are 12" long and 4" tall, so every layer takes 1 block per
 * linear ft and every foot of height is 3 layers. Blocks bought = blocks laid + the waste %, rounded up. Labor is per block
 * laid (= per linear ft per layer), and the footing is per linear ft of wall. One quote line: quantity = blocks bought.
 */
export const BLOCK_L_IN = 12, BLOCK_H_IN = 4, WALL_H_DEFAULT = 24, BLOCK_WASTE_DEFAULT = 5;
/** Belgard block colours (David's swatch photos 2026-12-03), made into seamless 3 ft x 2 ft running-bond tiles in public/walls */
export const WALL_COLORS = [
  { key: "sierra", name: "Sierra", hex: "#8d7a66", photo: "/walls/wall-sierra.jpg" },
  { key: "shaded_gray", name: "Shaded Gray", hex: "#77736e", photo: "/walls/wall-shaded-gray.jpg" },
  { key: "bella", name: "Bella", hex: "#8f7a5c", photo: "/walls/wall-bella.jpg" },
  { key: "hickory", name: "Hickory", hex: "#77706a", photo: "/walls/wall-hickory.jpg" },
  { key: "anthracite", name: "Anthracite", hex: "#55524f", photo: "/walls/wall-anthracite.jpg" },
] as const;
export const wallColor = (key: string | null | undefined) => WALL_COLORS.find((c) => c.key === key) ?? WALL_COLORS[0];
export type BlockSpec = { len: number; h: number; waste: number; footPrice: number; footCost: number };
export function blockOf(p: DrawP): BlockSpec | null {
  const d = drawOf(p);
  if (d?.rule !== "blocks") return null;
  return { len: d.blockL ?? BLOCK_L_IN, h: d.blockH ?? BLOCK_H_IN, waste: d.waste ?? 0, footPrice: d.footPrice ?? 0, footCost: d.footCost ?? 0 };
}
/** Layers for a wall height (inches): rounded up to a whole layer, at least 1 */
export const wallLayers = (heightIn: number | null | undefined, blockH = BLOCK_H_IN) => Math.max(1, Math.ceil((heightIn && heightIn > 0 ? heightIn : WALL_H_DEFAULT) / blockH - 1e-6));
/** One wall: its length (ft, a hair over a foot isn't another foot), layers, blocks per layer and blocks laid */
export function wallBlocks(lengthFt: number, heightIn: number | null | undefined, spec: Pick<BlockSpec, "len" | "h">) {
  const ft = Math.max(0, Math.ceil(lengthFt - Math.max(1e-6, lengthFt * 1e-4)));
  const layers = wallLayers(heightIn, spec.h), perLayer = Math.ceil((ft * 12) / spec.len - 1e-6);
  return { ft, layers, perLayer, laid: perLayer * layers, heightIn: layers * spec.h };
}
/** Blocks to buy for the blocks laid: plus the waste %, rounded up to a whole block */
export const blocksBought = (laid: number, waste: number) => Math.ceil(laid * (1 + waste / 100) - 1e-6);
/** The block wall line's price: blocks bought × block price + blocks laid × labor + ft × footing, spread over the blocks bought */
export function blockLinePrice(w: { laid: number; bought: number; ft: number }, block: { price: number; cost: number }, labor: { price: number; cost: number } | null, spec: BlockSpec) {
  const total = w.bought * block.price + w.laid * (labor?.price ?? 0) + w.ft * spec.footPrice;
  const cost = w.bought * block.cost + w.laid * (labor?.cost ?? 0) + w.ft * spec.footCost;
  const q = Math.max(1, w.bought);
  return { quantity: w.bought, unitPrice: Math.round((total / q) * 10000) / 10000, unitCost: Math.round((cost / q) * 10000) / 10000, total, perFt: w.ft ? total / w.ft : 0 };
}
/** The installation item for block walls: "Wall- Belgard Wall installation" (per linear ft per layer = per block laid) */
export function isWallInstall(p: { name: string } | null | undefined) {
  return !!p && /wall/i.test(p.name) && /install|labor|labour/i.test(p.name) && !/remov|demo|haul|pergola|privacy|tv|bbq|kitchen|stucco/i.test(p.name);
}
const FT_IN = (inches: number) => { const f = Math.floor(inches / 12), i = Math.round(inches - f * 12); return f && i ? `${f}' ${i}"` : f ? `${f} ft` : `${i}"`; };
export const wallHeightText = FT_IN;
/** "40 ft of wall, 2 ft tall (6 layers) · 252 blocks" */
export function blockNote(w: { ft: number; laid: number; bought: number; walls: { ft: number; layers: number; heightIn: number }[]; colors?: string[] }) {
  const cs = [...new Set(w.colors ?? [])], color = cs.length ? ` · ${cs.map((c) => wallColor(c).name).join(", ")}` : "";
  const one = w.walls.length === 1 || w.walls.every((x) => x.layers === w.walls[0].layers);
  const size = one && w.walls[0] ? `${w.ft.toLocaleString("en-US")} ft of wall, ${FT_IN(w.walls[0].heightIn)} tall (${w.walls[0].layers} layers)` : `${w.ft.toLocaleString("en-US")} ft of wall (${w.walls.length} walls)`;
  return `${size} · ${w.bought.toLocaleString("en-US")} blocks${color}`;
}

/**
 * Stacked stone facing on masonry walls (David 2026-12-15, "CMU Masonry wall"): the rep turns it on per wall, picks one side
 * or both and the colour. Priced per sq ft of facing = wall length × height × sides, as its own quote line per colour.
 * Colours and pictures are the BBQ builder's (Settings › BBQ island designer › stacked stone colours).
 */
export type StoneFace = "front" | "back" | "both";
export const STONE_FACES: StoneFace[] = ["front", "back", "both"];
export const STONE_FACE_LABEL: Record<StoneFace, string> = { front: "One side", back: "Other side", both: "Both sides" };
export const STONE_PRICE_DEFAULT = 65;
export const STONE_WALL_H_DEFAULT = 36;
/** The BBQ builder's stone colours (same pictures), used when Settings hasn't changed them */
export const STONE_COLORS: { name: string; hex: string; img?: string }[] = [
  { name: "Ravenna Beige", hex: "#c8b19b", img: "/bbq/stone/ravenna-beige.webp" },
  { name: "Sierra Sands", hex: "#998979", img: "/bbq/stone/sierra-sands.webp" },
  { name: "Jura Slate", hex: "#907961", img: "/bbq/stone/jura-slate.webp" },
  { name: "Monterey Black", hex: "#4c4e52", img: "/bbq/stone/monterey-black.webp" },
  { name: "Midnight Eclipse", hex: "#959a9c", img: "/bbq/stone/midnight-eclipse.webp" },
];
const STONE_WORDS = /\bcmu\b|masonry/i;
/** A poured-grout CMU (8x8x16 concrete block) wall, not a Belgard Easton / Weston one: shows as plain gray block (David 2026-12-15) */
export const isCmuWall = (p: DrawP) => !!p && STONE_WORDS.test(p.name);
/** CMU block in 3D: plain gray concrete, 16" long, 8" tall */
export const CMU_GRAY = "#9b9a96", CMU_L_IN = 16, CMU_H_IN = 8;
/** Whether a wall item can take stacked stone, and its price / cost per sq ft of facing */
export function stoneOf(p: DrawP): { price: number; cost: number } | null {
  if (!p || p.unit === "SQFT") return null;
  const d = drawOf(p);
  if (d?.stone === false || (!d?.stone && !STONE_WORDS.test(p.name))) return null;
  return { price: d?.stonePrice ?? STONE_PRICE_DEFAULT, cost: d?.stoneCost ?? 0 };
}
/** The wall's height in inches for its stone: the height picked on the wall, else the item's name ("3 FT CMU…"), else 3 ft */
export function stoneWallH(s: Pick<Shape, "wallH">, p: DrawP) {
  const bl = blockOf(p);
  if (bl) return wallLayers(s.wallH, bl.h) * bl.h;
  if (s.wallH) return s.wallH;
  const m = p?.name.match(/(\d+(?:\.\d+)?)\s*(?:ft|foot|feet|')(?![a-z])/i);
  const ft = m ? Number(m[1]) : 0;
  return ft > 0 && ft <= 20 ? ft * 12 : STONE_WALL_H_DEFAULT;
}
/** Sq ft of stone on one wall: length (ft) × height × 1 or 2 sides */
export const stoneSqft = (lengthFt: number, heightIn: number, face: StoneFace) => lengthFt * (heightIn / 12) * (face === "both" ? 2 : 1);
/** "40 ft of wall × 3 ft tall, both sides" */
export function stoneNote(walls: { ft: number; heightIn: number; face: StoneFace }[]) {
  const ft = Math.round(walls.reduce((a, w) => a + w.ft, 0) * 10) / 10;
  const same = walls.every((w) => w.heightIn === walls[0].heightIn && (w.face === "both") === (walls[0].face === "both"));
  if (walls.length && same) return `${ft.toLocaleString("en-US")} ft of wall × ${FT_IN(walls[0].heightIn)} tall, ${walls[0].face === "both" ? "both sides" : "one side"}`;
  return `${ft.toLocaleString("en-US")} ft of wall (${walls.length} walls)`;
}

/** Every wall with stone on it, added up into one quote line per colour (and price): sq ft rounded up to a whole foot */
export function stoneGroups(shapes: Shape[], productOf: (id: string) => DrawP, measured: Map<string, { measure: number; perimeter: number }>) {
  const out = new Map<string, { color: string; price: number; cost: number; sqft: number; section: string | null; walls: { ft: number; heightIn: number; face: StoneFace }[] }>();
  for (const s of shapes) {
    if (!s.stone || (s.kind !== "line" && s.kind !== "area") || isReference(s.category)) continue;
    const pr = s.items.map((it) => productOf(it.productId)).find((x) => stoneOf(x)), st = stoneOf(pr), mm = measured.get(s.id);
    if (!pr || !st || !mm) continue;
    const ft = s.kind === "line" ? mm.measure : mm.perimeter, heightIn = stoneWallH(s, pr), color = s.stone.color || STONE_COLORS[0].name;
    const key = `${color}|${st.price}|${st.cost}`, g = out.get(key) ?? { color, price: st.price, cost: st.cost, sqft: 0, section: pr.section ?? null, walls: [] };
    g.sqft += stoneSqft(ft, heightIn, s.stone.face); g.walls.push({ ft, heightIn, face: s.stone.face }); out.set(key, g);
  }
  return [...out.values()].map((g) => ({ ...g, sqft: Math.ceil(g.sqft - 1e-6) })).filter((g) => g.sqft > 0);
}
export const STONE_LINE_NAME = "Stacked stone wall facing";

/** Travertine wall caps (David 2026-12-15): 12" x 12" caps along the top of a masonry wall, so one cap per foot (rounded up).
 *  Priced $20 per linear ft, install and material. */
export const CAP_IN = 12, CAP_PRICE_DEFAULT = 20;
export const CAP_LINE_NAME = "Travertine wall cap (12\" x 12\")";
export const capLineName = (color: string) => `Travertine wall cap (12" x 12", ${color})`;
/** The cap's travertine colour (Ivory unless picked) */
export const capColor = (key: string | null | undefined) => TRAVERTINE_COLORS.find((c) => c.key === key) ?? TRAVERTINE_COLORS[0];
export function capOf(p: DrawP): { price: number; cost: number } | null {
  if (!stoneOf(p)) return null;
  const d = drawOf(p);
  return { price: d?.capPrice ?? CAP_PRICE_DEFAULT, cost: d?.capCost ?? 0 };
}
export const capsFor = (lengthFt: number) => Math.max(0, Math.ceil((lengthFt * 12) / CAP_IN - 1e-6));
/** Every capped wall added up into one quote line per price */
export function capGroups(shapes: Shape[], productOf: (id: string) => DrawP, measured: Map<string, { measure: number; perimeter: number }>) {
  const out = new Map<string, { price: number; cost: number; caps: number; ft: number; section: string | null; color: string }>();
  for (const s of shapes) {
    if (!s.cap || (s.kind !== "line" && s.kind !== "area") || isReference(s.category)) continue;
    const pr = s.items.map((it) => productOf(it.productId)).find((x) => capOf(x)), c = capOf(pr), mm = measured.get(s.id);
    if (!pr || !c || !mm) continue;
    const color = capColor(s.capColor).name, ft = s.kind === "line" ? mm.measure : mm.perimeter, key = `${color}|${c.price}|${c.cost}`;
    const g = out.get(key) ?? { ...c, caps: 0, ft: 0, section: pr.section ?? null, color };
    g.caps += capsFor(ft); g.ft += ft; out.set(key, g);
  }
  return [...out.values()].filter((g) => g.caps > 0);
}

/** A short summary of the quantity rule, for lists ("1 ton per 110 sq ft · +5% waste") */
export function ruleText(p: DrawP, kind?: ShapeKind) {
  const d = drawOf(p), per = perOf(p, kind ?? (p?.unit === "LINFT" ? "line" : "area")), u = p?.unit === "LINFT" ? "ft" : "sq ft";
  const ov = overOf(p);
  const pl = palletOf(p);
  const bl = blockOf(p);
  if (isFillItem(p)) return [`fill dirt: sq ft × height → cu yd × ${fillTonsPerYd(p)} tons/cu yd, rounded up`, d?.waste ? `+${d.waste}% waste` : "", d?.min ? `min ${d.min}` : ""].filter(Boolean).join(" · ");
  if (bl) return [`block wall: ${bl.len}" × ${bl.h}" blocks, ${12 / bl.h} layers per ft of height`, bl.waste ? `+${bl.waste}% waste` : "", bl.footPrice ? `footing $${bl.footPrice}/ft` : ""].filter(Boolean).join(" · ");
  const parts = [ov !== null ? `installed + product${ov ? ` (+${ov}%)` : ""}${pl ? ` in ${pl} sq ft pallets` : ""}` : isTurfItem(p) ? `${rollSpec(p).w} ft rolls up to ${rollSpec(p).max} ft` : per ? `1 ${per.unit} per ${per.per} ${u}` : d?.rule === "measure" ? "as measured" : ""];
  if (d?.waste) parts.push(`+${d.waste}% waste`);
  if (d?.min) parts.push(`min ${d.min}`);
  return parts.filter(Boolean).join(" · ");
}
