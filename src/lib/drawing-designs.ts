/**
 * Pergola / Outdoor kitchen / Fire pit builders inside the site drawing (David 2026-12-05): what each finished design
 * looks like on the 2D drawing. Footprints are in the design's own feet (x right, z toward the front / cook side), the
 * same way the drawing grid runs (x east, y down), so they only need turning and moving into place.
 */
import { islandOutline, pitFoot, toYard, type BbqDesign } from "./bbq-design";
import type { PergolaDesign } from "./pergola-design";
import type { DesignTag } from "./site-drawing";

export type XY = [number, number];
export type Piece = { tag: DesignTag; label: string; pts: XY[] };

const ftText = (n: number) => `${Math.round(n * 10) / 10}`;

/** The pergola's roof, centred on 0,0 (front toward +y). Nothing until a size is picked. */
export function pergolaPieces(d: PergolaDesign, index = 0): Piece[] {
  if (!d.width || !d.depth) return [];
  const w = d.width / 2, h = d.depth / 2;
  return [{ tag: "pergola", label: `Pergola${index ? ` ${index + 1}` : ""} ${ftText(d.width)} × ${ftText(d.depth)} ft (3D)`, pts: [[-w, -h], [w, -h], [w, h], [-w, h]] }];
}

/** Each island's outline (tag "bbq") and each fire pit's square (tag "firepit"), where they sit in the builder's yard. */
export function bbqPieces(d: BbqDesign): Piece[] {
  const many = d.islands.length > 1, pits = d.firepits.length > 1;
  return [
    ...d.islands.map((isl, i): Piece => ({ tag: "bbq", label: `Outdoor kitchen${many ? ` ${i + 1}` : ""} (3D)`,
      pts: islandOutline(isl).map((e) => { const p = toYard(isl, e.a); return [p.x, p.z] as XY; }) })),
    ...d.firepits.map((fp, i): Piece => {
      const f = pitFoot(fp), w = f.w / 2, h = f.d / 2;
      return { tag: "firepit", label: `Fire pit${pits ? ` ${i + 1}` : ""} ${ftText(f.w)} × ${ftText(f.d)} ft (3D)`,
        pts: ([[-w, -h], [w, -h], [w, h], [-w, h]] as XY[]).map(([x, z]) => { const p = toYard(fp, { x, z }); return [p.x, p.z] as XY; }) };
    }),
  ];
}

/** Middle of the box round a set of outlines. */
export function boxCenter(list: XY[][]): XY {
  const all = list.flat();
  if (!all.length) return [0, 0];
  const xs = all.map((p) => p[0]), ys = all.map((p) => p[1]);
  return [(Math.min(...xs) + Math.max(...xs)) / 2, (Math.min(...ys) + Math.max(...ys)) / 2];
}

/** Turns outlines `deg` clockwise (seen from above) round their own middle `c`, then moves that middle to `at`. */
export function placePieces(list: XY[][], c: XY, at: XY, deg: number): XY[][] {
  const r = (deg * Math.PI) / 180, cos = Math.cos(r), sin = Math.sin(r);
  return list.map((pts) => pts.map(([x, y]) => { const dx = x - c[0], dy = y - c[1]; return [at[0] + dx * cos - dy * sin, at[1] + dx * sin + dy * cos] as XY; }));
}

/** The middle of outlines that were turned `deg` clockwise, measured along their own turn (so an L-shaped or turned kitchen
 *  gets the same middle placePieces used, not the middle of the tilted box round it). */
export function turnedCenter(placed: XY[][], deg: number): XY {
  const r = (deg * Math.PI) / 180, cos = Math.cos(r), sin = Math.sin(r);
  const u = boxCenter(placed.map((pts) => pts.map(([x, y]) => [x * cos + y * sin, -x * sin + y * cos] as XY)));
  return [u[0] * cos - u[1] * sin, u[0] * sin + u[1] * cos];
}

/** Where point `p` of a design (in the builder's own feet) sits on the drawing, from the footprints placed for its `pieces`.
 *  View in 3D stands the models with this, so they land exactly on their 2D footprints (David 2026-12-05). */
export function designPoint(pieces: XY[][], placed: XY[][], deg: number, p: XY): XY {
  const at = turnedCenter(placed, deg), c = boxCenter(pieces), r = (deg * Math.PI) / 180, cos = Math.cos(r), sin = Math.sin(r);
  const dx = p[0] - c[0], dy = p[1] - c[1];
  return [at[0] + dx * cos - dy * sin, at[1] + dx * sin + dy * cos];
}

/** Where View in 3D stands a design's model, from the footprints placed for it: a pergola by its middle, an outdoor kitchen /
 *  fire pit by the middle of the whole BBQ design (both models are built round that). Null without footprints. */
export function modelSpot(tag: DesignTag, pieces: Piece[], placed: XY[][], deg: number): { x: number; z: number; rot: number } | null {
  const own = pieces.filter((p) => p.tag === tag).map((p) => p.pts);
  if (!own.length || !placed.length) return null;
  const [x, z] = designPoint(own, placed, deg, tag === "pergola" ? [0, 0] : boxCenter(pieces.map((p) => p.pts)));
  return { x, z, rot: deg };
}

/** Direction `dir` turned `deg` clockwise (seen from above), the same turn placePieces gives. */
export function turnDir(deg: number, dir: XY = [1, 0]): XY {
  const r = (deg * Math.PI) / 180, cos = Math.cos(r), sin = Math.sin(r), n = Math.hypot(dir[0], dir[1]) || 1;
  return [(dir[0] * cos - dir[1] * sin) / n, (dir[0] * sin + dir[1] * cos) / n];
}
/** A footprint's size measured along its own sides: w along unit direction `u`, d across it (David 2026-12-15: resizing a
 *  pergola / fire pit footprint in 2D changes the design). */
export function sizeAlong(pts: XY[], u: XY): { w: number; d: number } {
  const a = pts.map(([x, y]) => x * u[0] + y * u[1]), b = pts.map(([x, y]) => -x * u[1] + y * u[0]);
  return { w: Math.max(...a) - Math.min(...a), d: Math.max(...b) - Math.min(...b) };
}
