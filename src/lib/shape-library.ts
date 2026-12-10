/**
 * Shapes library on site drawings (David 2026-12-10: "add a shapes library into the design center"), like ArcSite's.
 * Reps open Shapes on the drawing, pick a ready-made shape and it lands in the middle of the screen at real size.
 *
 *  - Outlines (rectangle, L, circle, kidney pool, curved bed…): placed as ordinary closed outlines the rep can fill with
 *    products, resize and turn like anything they drew. Pools and spas go down as water (category "cutout", not priced),
 *    so turf and pavers around them leave them out.
 *  - Objects (patio set, car, shed, hot tub…): one piece, not priced, drawn as a symbol (Shape.sym = "lib:<key>").
 *  - Ryze's own shapes from Settings › Drawing shapes join the library too (group and how they're placed are set there).
 *
 * Plain data and maths, no React: used by the drawing screen, its picture and View in 3D.
 */
import type { DrawSymbol, SymbolPart } from "./site-drawing";

type XY = [number, number];
export type LibOutline = {
  key: string; name: string; group: string; w: number; h: number;
  /** "cutout" = water (pools, spas), else an outline to fill */
  category: "outline" | "cutout";
  /** stays round: one size (its diameter), and the Circle tool's ⌀ works on it */
  circle?: boolean;
  /** width and length stay the same (square, octagon…) */
  square?: boolean;
  pts: () => XY[];
};

const TAU = Math.PI * 2;
/** Points on a closed curve r(t) (unit-ish), starting at the top and going clockwise on screen. */
const polar = (r: (t: number) => number, n = 64, sx = 1, sy = 1): XY[] =>
  Array.from({ length: n }, (_, i) => { const t = (i / n) * TAU, k = r(t); return [Math.sin(t) * k * sx, -Math.cos(t) * k * sy] as XY; });
const arc = (cx: number, cy: number, r: number, a0: number, a1: number, n: number): XY[] =>
  Array.from({ length: n + 1 }, (_, i) => { const t = a0 + ((a1 - a0) * i) / n; return [cx + r * Math.sin(t), cy - r * Math.cos(t)] as XY; });
const roundRect = (w: number, h: number, r: number, n = 6): XY[] => [
  ...arc(w - r, r, r, 0, Math.PI / 2, n), ...arc(w - r, h - r, r, Math.PI / 2, Math.PI, n),
  ...arc(r, h - r, r, Math.PI, Math.PI * 1.5, n), ...arc(r, r, r, Math.PI * 1.5, TAU, n)];

/** Stretches points to exactly w × h feet around (0, 0), so typed sizes are the real outside size. */
export function fitTo(pts: XY[], w: number, h: number): XY[] {
  const xs = pts.map((p) => p[0]), ys = pts.map((p) => p[1]);
  const x0 = Math.min(...xs), x1 = Math.max(...xs), y0 = Math.min(...ys), y1 = Math.max(...ys);
  const kx = x1 - x0 > 1e-9 ? w / (x1 - x0) : 1, ky = y1 - y0 > 1e-9 ? h / (y1 - y0) : 1;
  const r = (n: number) => Math.round(n * 1000) / 1000;
  return pts.map(([x, y]) => [r((x - (x0 + x1) / 2) * kx), r((y - (y0 + y1) / 2) * ky)] as XY)
    // two points in the same spot would make a zero-length side
    .filter((q, i, a) => i === 0 || Math.hypot(q[0] - a[i - 1][0], q[1] - a[i - 1][1]) > 1e-6);
}

export const LIB_OUTLINES: LibOutline[] = [
  // ── Basic shapes ──
  { key: "rect", name: "Rectangle", group: "Basic shapes", w: 20, h: 12, category: "outline", pts: () => [[0, 0], [1, 0], [1, 1], [0, 1]] },
  { key: "square", name: "Square", group: "Basic shapes", w: 12, h: 12, square: true, category: "outline", pts: () => [[0, 0], [1, 0], [1, 1], [0, 1]] },
  { key: "circle", name: "Circle", group: "Basic shapes", w: 12, h: 12, circle: true, square: true, category: "outline", pts: () => polar(() => 1, 48) },
  { key: "oval", name: "Oval", group: "Basic shapes", w: 20, h: 12, category: "outline", pts: () => polar(() => 1, 48) },
  { key: "lshape", name: "L-shape", group: "Basic shapes", w: 24, h: 20, category: "outline", pts: () => [[0, 0], [0.4, 0], [0.4, 0.6], [1, 0.6], [1, 1], [0, 1]] },
  { key: "ushape", name: "U-shape", group: "Basic shapes", w: 30, h: 20, category: "outline", pts: () => [[0, 0], [0.3, 0], [0.3, 0.6], [0.7, 0.6], [0.7, 0], [1, 0], [1, 1], [0, 1]] },
  { key: "tshape", name: "T-shape", group: "Basic shapes", w: 24, h: 20, category: "outline", pts: () => [[0, 0], [1, 0], [1, 0.4], [0.65, 0.4], [0.65, 1], [0.35, 1], [0.35, 0.4], [0, 0.4]] },
  { key: "roundrect", name: "Rounded rectangle", group: "Basic shapes", w: 20, h: 12, category: "outline", pts: () => roundRect(20, 12, 3) },
  { key: "half", name: "Half circle", group: "Basic shapes", w: 16, h: 8, category: "outline", pts: () => arc(0, 0, 1, -Math.PI / 2, Math.PI / 2, 24) },
  { key: "quarter", name: "Quarter circle", group: "Basic shapes", w: 12, h: 12, square: true, category: "outline", pts: () => [[0, 0], ...arc(0, 0, 1, Math.PI / 2, Math.PI, 16)] },
  { key: "triangle", name: "Triangle", group: "Basic shapes", w: 14, h: 12, category: "outline", pts: () => [[0.5, 0], [1, 1], [0, 1]] },
  { key: "rtriangle", name: "Right triangle", group: "Basic shapes", w: 12, h: 12, category: "outline", pts: () => [[0, 0], [1, 1], [0, 1]] },
  { key: "hexagon", name: "Hexagon", group: "Basic shapes", w: 12, h: 12, square: true, category: "outline", pts: () => polar(() => 1, 6) },
  { key: "octagon", name: "Octagon", group: "Basic shapes", w: 12, h: 12, square: true, category: "outline", pts: () => Array.from({ length: 8 }, (_, i) => { const t = ((i + 0.5) / 8) * TAU; return [Math.sin(t), -Math.cos(t)] as XY; }) },
  { key: "clipped", name: "Clipped corner", group: "Basic shapes", w: 20, h: 14, category: "outline", pts: () => [[0, 0], [0.7, 0], [1, 0.35], [1, 1], [0, 1]] },
  // ── Patios & paths ──
  { key: "radiuspatio", name: "Patio, rounded front", group: "Patios & paths", w: 20, h: 14, category: "outline", pts: () => [[0, 0], [20, 0], [20, 8], ...arc(10, 8, 10, Math.PI / 2, Math.PI * 1.5, 20).map(([x, y]) => [x, 8 + (y - 8) * 0.6] as XY)] },
  { key: "path", name: "Straight path", group: "Patios & paths", w: 4, h: 20, category: "outline", pts: () => [[0, 0], [1, 0], [1, 1], [0, 1]] },
  { key: "curvepath", name: "Curved path", group: "Patios & paths", w: 12, h: 24, category: "outline", pts: () => {
    const n = 16, side = (o: number) => Array.from({ length: n + 1 }, (_, i) => { const t = i / n; return [Math.sin(t * Math.PI * 1.2) * 4 + o, t * 24] as XY; });
    return [...side(0), ...side(4).reverse()];
  } },
  { key: "steppers", name: "Stepping pad", group: "Patios & paths", w: 2, h: 2, square: true, category: "outline", pts: () => [[0, 0], [1, 0], [1, 1], [0, 1]] },
  // ── Planters & beds ──
  { key: "kidneybed", name: "Kidney bed", group: "Planters & beds", w: 16, h: 8, category: "outline", pts: () => polar((t) => 1 - 0.32 * Math.exp(-((t - Math.PI) ** 2) / 0.35), 48, 1, 0.55) },
  { key: "crescent", name: "Crescent bed", group: "Planters & beds", w: 18, h: 7, category: "outline", pts: () => [...arc(0, 0, 1, -1.2, 1.2, 20), ...arc(0, 0.5, 1.27, 0.825, -0.825, 20).slice(1, -1)] },
  { key: "cornerbed", name: "Corner bed", group: "Planters & beds", w: 10, h: 10, square: true, category: "outline", pts: () => [[0, 0], [1, 0], ...arc(0.35, 0.35, 0.65, Math.PI / 2, Math.PI, 14), [0, 1]] },
  { key: "wavybed", name: "Bed along a wall", group: "Planters & beds", w: 24, h: 6, category: "outline", pts: () => {
    const n = 24; return [[0, 0], [1, 0], ...Array.from({ length: n + 1 }, (_, i) => { const t = 1 - i / n; return [t, 0.6 + 0.4 * Math.sin(t * Math.PI * 2) ** 2] as XY; })];
  } },
  { key: "teardrop", name: "Teardrop bed", group: "Planters & beds", w: 8, h: 14, category: "outline", pts: () => Array.from({ length: 48 }, (_, i) => { const t = (i / 48) * TAU; return [Math.sin(t) * Math.sin(t / 2), -Math.cos(t)] as XY; }) },
  { key: "islandbed", name: "Island bed", group: "Planters & beds", w: 14, h: 9, category: "outline", pts: () => polar((t) => 1 + 0.12 * Math.sin(3 * t) + 0.08 * Math.cos(2 * t), 48, 1, 0.65) },
  { key: "treering", name: "Tree ring", group: "Planters & beds", w: 6, h: 6, circle: true, square: true, category: "outline", pts: () => polar(() => 1, 48) },
  { key: "raised", name: "Raised planter", group: "Planters & beds", w: 8, h: 4, category: "outline", pts: () => [[0, 0], [1, 0], [1, 1], [0, 1]] },
  // ── Pools & water ──
  { key: "pool", name: "Rectangle pool", group: "Pools & water", w: 32, h: 16, category: "cutout", pts: () => [[0, 0], [1, 0], [1, 1], [0, 1]] },
  { key: "roundpool", name: "Rounded pool", group: "Pools & water", w: 32, h: 16, category: "cutout", pts: () => roundRect(32, 16, 4) },
  { key: "romanpool", name: "Pool, round end", group: "Pools & water", w: 36, h: 16, category: "cutout", pts: () => [[0, 0], [28, 0], ...arc(28, 8, 8, 0, Math.PI, 16).slice(1, -1), [28, 16], [0, 16]] },
  { key: "kidneypool", name: "Kidney pool", group: "Pools & water", w: 34, h: 18, category: "cutout", pts: () => polar((t) => 1 - 0.28 * Math.exp(-((t - Math.PI) ** 2) / 0.3), 64, 1, 0.55) },
  { key: "freeform", name: "Freeform pool", group: "Pools & water", w: 34, h: 18, category: "cutout", pts: () => polar((t) => 1 + 0.14 * Math.sin(2 * t + 0.6) + 0.08 * Math.cos(3 * t), 64, 1, 0.6) },
  { key: "lpool", name: "L-shaped pool", group: "Pools & water", w: 34, h: 22, category: "cutout", pts: () => [[0, 0], [1, 0], [1, 0.6], [0.35, 0.6], [0.35, 1], [0, 1]] },
  { key: "roundspa", name: "Round spa", group: "Pools & water", w: 8, h: 8, circle: true, square: true, category: "cutout", pts: () => polar(() => 1, 48) },
  { key: "squarespa", name: "Square spa", group: "Pools & water", w: 8, h: 8, square: true, category: "cutout", pts: () => [[0, 0], [1, 0], [1, 1], [0, 1]] },
  { key: "pond", name: "Pond", group: "Pools & water", w: 10, h: 7, category: "cutout", pts: () => polar((t) => 1 + 0.1 * Math.sin(3 * t + 1) + 0.06 * Math.cos(5 * t), 48, 1, 0.7) },
];

/** An outline's points at a size (feet around its middle). */
export function libOutlinePts(o: LibOutline, w: number, h: number): XY[] { return fitTo(o.pts(), w, o.square ? w : h); }

// ── Objects: one piece, not priced ──
const box = (x: number, y: number, w: number, h: number, category = "reference", color?: string): SymbolPart =>
  ({ kind: "area", category, pts: [[x, y], [x + w, y], [x + w, y + h], [x, y + h]], ...(color ? { color } : {}) });
const ring = (x: number, y: number, r: number, category = "reference", n = 32): SymbolPart =>
  ({ kind: "area", category, pts: Array.from({ length: n }, (_, i) => { const t = (i / n) * TAU; return [x + r * Math.sin(t), y - r * Math.cos(t)] as [number, number]; }) });
const line = (pts: [number, number][], color?: string): SymbolPart => ({ kind: "line", category: "reference_line", pts, ...(color ? { color } : {}) });
const label = (x: number, y: number, t: string): SymbolPart => ({ kind: "text", category: "text", pts: [[x, y]], label: t });
const r3 = (n: number) => Math.round(n * 1000) / 1000;
/** Centres the parts on (0, 0) and works out the size. */
function obj(key: string, name: string, group: string, parts: SymbolPart[], rotate = false): DrawSymbol & { group: string; off: [number, number] } {
  const all = parts.filter((p) => p.kind !== "text").flatMap((p) => p.pts);
  const xs = all.map((p) => p[0]), ys = all.map((p) => p[1]);
  const cx = (Math.min(...xs) + Math.max(...xs)) / 2, cy = (Math.min(...ys) + Math.max(...ys)) / 2;
  const moved = parts.map((p) => ({ ...p, pts: p.pts.map(([x, y]) => (rotate ? [r3(y - cy), r3(x - cx)] : [r3(x - cx), r3(y - cy)]) as [number, number]) }));
  const w = r3(Math.max(...xs) - Math.min(...xs)), h = r3(Math.max(...ys) - Math.min(...ys));
  // `off`: where the drawn middle sits in the coordinates the parts were written in (the 3D models use the same ones)
  return { id: `lib:${key}`, name, group, w: rotate ? h : w, h: rotate ? w : h, parts: moved, off: [cx, cy] };
}
const chairsAround = (cx: number, cy: number, d: number, n: number, s = 1.6): SymbolPart[] =>
  Array.from({ length: n }, (_, i) => { const t = (i / n) * TAU, x = cx + d * Math.sin(t), y = cy - d * Math.cos(t); return box(x - s / 2, y - s / 2, s, s); });

export const LIB_OBJECTS: (DrawSymbol & { group: string; off: [number, number] })[] = [
  // Furniture
  obj("table4", "Round table, 4 chairs", "Patio furniture", [ring(0, 0, 1.8), ...chairsAround(0, 0, 2.9, 4)]),
  obj("table6", "Dining table, 6 chairs", "Patio furniture", [box(-3.5, -1.6, 7, 3.2), ...[-2.3, 0, 2.3].flatMap((x) => [box(x - 0.8, -3.6, 1.6, 1.6), box(x - 0.8, 2, 1.6, 1.6)])]),
  obj("bistro", "Bistro set", "Patio furniture", [ring(0, 0, 1.2), ...chairsAround(0, 0, 2.1, 2, 1.4)]),
  obj("sectional", "Sectional sofa + table", "Patio furniture", [
    { kind: "area", category: "reference", pts: [[0, 0], [9, 0], [9, 3], [3, 3], [3, 9], [0, 9]] }, line([[0.8, 0.8], [9, 0.8]]), line([[0.8, 0.8], [0.8, 9]]), box(4.5, 4.5, 3.5, 2.2)]),
  obj("sofa", "Sofa + 2 chairs", "Patio furniture", [box(0, 0, 7, 3), line([[0, 0.8], [7, 0.8]]), box(2, 4.2, 3, 1.8), box(-0.5, 7, 2.6, 2.6), box(4.9, 7, 2.6, 2.6)]),
  obj("lounger", "Lounge chair", "Patio furniture", [box(0, 0, 2.3, 6.5), line([[0, 2], [2.3, 2]])]),
  obj("loungers", "2 loungers + side table", "Patio furniture", [box(0, 0, 2.3, 6.5), line([[0, 2], [2.3, 2]]), ring(3.4, 1.2, 0.7), box(4.5, 0, 2.3, 6.5), line([[4.5, 2], [6.8, 2]])]),
  obj("adirondack", "Adirondack chairs + fire bowl", "Patio furniture", [ring(0, 0, 1.6, "cutout"), ...chairsAround(0, 0, 4, 4, 2.4)]),
  obj("bench", "Bench", "Patio furniture", [box(0, 0, 5, 1.6)]),
  obj("umbrella", "Patio umbrella", "Patio furniture", [ring(0, 0, 4.5, "reference", 8), ...Array.from({ length: 4 }, (_, i) => { const t = (i / 8) * TAU; return line([[4.5 * Math.sin(t), -4.5 * Math.cos(t)], [-4.5 * Math.sin(t), 4.5 * Math.cos(t)]]); })]),
  obj("hammock", "Hammock", "Patio furniture", [box(0, 0, 4, 13), line([[2, 0.5], [2, 12.5]])]),
  // Yard items
  obj("grill", "Grill", "Yard items", [box(0, 0, 5, 2.2), line([[1.3, 0], [1.3, 2.2]]), line([[3.7, 0], [3.7, 2.2]])]),
  obj("hottub", "Hot tub", "Yard items", [box(0, 0, 7.5, 7.5), { kind: "area", category: "cutout", pts: roundRect(6.5, 6.5, 1.5, 4).map(([x, y]) => [x + 0.5, y + 0.5] as [number, number]) }]),
  obj("firebowl", "Fire bowl", "Yard items", [ring(0, 0, 1.75), ring(0, 0, 1.1, "cutout")]),
  obj("fountain", "Fountain", "Yard items", [ring(0, 0, 2.5, "cutout"), ring(0, 0, 0.8)]),
  obj("pot", "Planter pot", "Yard items", [ring(0, 0, 1), ring(0, 0, 0.75)]),
  obj("trampoline", "Trampoline (14 ft)", "Yard items", [ring(0, 0, 7, "reference", 40), ring(0, 0, 5.8, "reference", 40)]),
  obj("playset", "Playset + slide", "Yard items", [box(0, 0, 6, 6), line([[0, 0], [6, 6]]), line([[6, 0], [0, 6]]), box(6, 2, 8, 2), box(-10, 1, 10, 0.5), box(-9, 0.4, 1.6, 0.6), box(-5, 0.4, 1.6, 0.6)]),
  obj("shed", "Shed (8 × 10)", "Yard items", [box(0, 0, 10, 8), line([[0, 4], [10, 4]]), label(5, 2.2, "Shed")]),
  obj("doghouse", "Dog house", "Yard items", [box(0, 0, 3.5, 3), line([[0, 1.5], [3.5, 1.5]])]),
  obj("ac", "AC unit", "Yard items", [box(0, 0, 3, 3), ring(1.5, 1.5, 1.1)]),
  obj("poolequip", "Pool equipment pad", "Yard items", [box(0, 0, 8, 4), ring(1.5, 2, 1), ring(4, 2, 1), box(5.7, 0.8, 1.6, 2.4)]),
  obj("trash", "Trash cans", "Yard items", [box(0, 0, 2.2, 2.6), box(2.6, 0, 2.2, 2.6)]),
  obj("hoop", "Basketball hoop", "Yard items", [box(0, 0, 4, 1.2), line([[2, 1.2], [2, 3]]), ring(2, 3.9, 0.9)]),
  obj("gate", "Gate (4 ft)", "Yard items", [line([[0, 0], [4, 0]]), { kind: "line", category: "reference_line", pts: Array.from({ length: 9 }, (_, i) => { const t = (i / 8) * (Math.PI / 2); return [4 * Math.cos(t), 4 * Math.sin(t)] as [number, number]; }), dash: "dashed" }]),
  // Vehicles & structures
  obj("car", "Car", "Cars & structures", [{ kind: "area", category: "reference", pts: roundRect(6, 15, 1.2, 4) }, box(0.6, 3.8, 4.8, 2.6), box(0.6, 9.6, 4.8, 2)]),
  obj("truck", "Pickup truck", "Cars & structures", [{ kind: "area", category: "reference", pts: roundRect(6.8, 19, 1, 4) }, box(0.6, 3.5, 5.6, 3.5), box(0.5, 9.5, 5.8, 9)]),
  obj("golfcart", "Golf cart", "Cars & structures", [{ kind: "area", category: "reference", pts: roundRect(4, 8, 0.8, 4) }, box(0.4, 2.2, 3.2, 1.5)]),
  obj("rv", "RV / trailer", "Cars & structures", [box(0, 0, 8, 30), line([[0, 6], [8, 6]])]),
  obj("column", "Column / post", "Cars & structures", [box(0, 0, 1.5, 1.5)]),
];

/** The built-in objects by id ("lib:<key>"), for drawing them. */
export const LIB_OBJECT_BY_ID = new Map(LIB_OBJECTS.map((o) => [o.id, o as DrawSymbol]));
/** Where an object's drawn middle sits in the feet its parts (and its 3D model) were written in. */
export const LIB_OBJECT_OFF = new Map(LIB_OBJECTS.map((o) => [o.id, o.off]));
export const isLibSymbol = (id: string | null | undefined) => !!id && id.startsWith("lib:");

/** How the library's groups are ordered. Ryze's own shapes from Settings come first. */
export const LIB_GROUPS = ["Basic shapes", "Patios & paths", "Planters & beds", "Pools & water", "Patio furniture", "Yard items", "Cars & structures"];
