/**
 * Flat geometry for the drawing canvas (the ArcSite-style grid in feet). Shapes are saved as lat/lng so they still sit on
 * the satellite view and Moasure imports; the canvas works in feet around a fixed origin: x runs east, y runs south
 * (down the screen). Also: snapping, the green "distance to the nearest line" guides, and "Fill Area - Pick Internal
 * Point" (tap inside any closed region made by the lines, even overlapping ones, and get that region as a shape).
 */
import type { DrawingData, Pt, SymbolPart } from "@/lib/site-drawing";

export type XY = [number, number];
const FT_PER_M = 3.280839895, R = 6378137;

/** Converts between lat/lng and feet around an origin. Equirectangular: exact enough across a yard. */
export function makeFrame(origin: Pt) {
  const k = Math.cos((origin[0] * Math.PI) / 180), f = (Math.PI / 180) * R * FT_PER_M;
  return {
    toFt: (p: Pt): XY => [(p[1] - origin[1]) * k * f, -(p[0] - origin[0]) * f],
    toLL: (q: XY): Pt => [origin[0] - q[1] / f, origin[1] + q[0] / (k * f)],
  };
}
export type Frame = ReturnType<typeof makeFrame>;

export const dist = (a: XY, b: XY) => Math.hypot(b[0] - a[0], b[1] - a[1]);
export const sub = (a: XY, b: XY): XY => [a[0] - b[0], a[1] - b[1]];
export const add = (a: XY, b: XY): XY => [a[0] + b[0], a[1] + b[1]];

/** Feet as ArcSite writes them: 15' or 12' 6". */
export function fmtFt(ft: number) {
  const inches = Math.round(Math.abs(ft) * 12), f = Math.floor(inches / 12), i = inches % 12;
  return i ? `${f}' ${i}"` : `${f}'`;
}

export function bbox(pts: XY[]) {
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const [x, y] of pts) { if (x < x0) x0 = x; if (y < y0) y0 = y; if (x > x1) x1 = x; if (y > y1) y1 = y; }
  return { x0, y0, x1, y1 };
}

export function polyArea(pts: XY[]) {
  let s = 0;
  for (let i = 0; i < pts.length; i++) { const a = pts[i], b = pts[(i + 1) % pts.length]; s += a[0] * b[1] - b[0] * a[1]; }
  return Math.abs(s / 2);
}

export function centroid(pts: XY[]): XY {
  let a = 0, cx = 0, cy = 0;
  for (let i = 0; i < pts.length; i++) {
    const [x1, y1] = pts[i], [x2, y2] = pts[(i + 1) % pts.length], f = x1 * y2 - x2 * y1;
    a += f; cx += (x1 + x2) * f; cy += (y1 + y2) * f;
  }
  if (Math.abs(a) < 1e-9) { const b = bbox(pts); return [(b.x0 + b.x1) / 2, (b.y0 + b.y1) / 2]; }
  return [cx / (3 * a), cy / (3 * a)];
}

export function pointInPoly(p: XY, pts: XY[]) {
  let inside = false;
  for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
    const [xi, yi] = pts[i], [xj, yj] = pts[j];
    if ((yi > p[1]) !== (yj > p[1]) && p[0] < ((xj - xi) * (p[1] - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}

/** Closest point on segment ab to p, and how far along (0..1). */
export function nearestOnSeg(p: XY, a: XY, b: XY): { q: XY; t: number; d: number } {
  const dx = b[0] - a[0], dy = b[1] - a[1], len2 = dx * dx + dy * dy;
  const t = len2 ? Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / len2)) : 0;
  const q: XY = [a[0] + dx * t, a[1] + dy * t];
  return { q, t, d: dist(p, q) };
}

function segIntersect(a: XY, b: XY, c: XY, d: XY): XY | null {
  const r = sub(b, a), s = sub(d, c), den = r[0] * s[1] - r[1] * s[0];
  if (Math.abs(den) < 1e-12) return null;
  const t = ((c[0] - a[0]) * s[1] - (c[1] - a[1]) * s[0]) / den, u = ((c[0] - a[0]) * r[1] - (c[1] - a[1]) * r[0]) / den;
  return t >= -1e-9 && t <= 1 + 1e-9 && u >= -1e-9 && u <= 1 + 1e-9 ? [a[0] + r[0] * t, a[1] + r[1] * t] : null;
}

/** Douglas-Peucker for an open path. */
export function simplifyPath(pts: XY[], eps: number): XY[] {
  if (pts.length < 3) return pts;
  const [a, b] = [pts[0], pts[pts.length - 1]];
  let best = 0, at = 0;
  for (let i = 1; i < pts.length - 1; i++) {
    const d = dist(a, b) < 1e-9 ? dist(pts[i], a) : nearestOnSeg(pts[i], a, b).d;
    if (d > best) { best = d; at = i; }
  }
  return best > eps ? [...simplifyPath(pts.slice(0, at + 1), eps).slice(0, -1), ...simplifyPath(pts.slice(at), eps)] : [a, b];
}
/** Douglas-Peucker for a closed loop (split at the point farthest from the first). */
export function simplifyLoop(pts: XY[], eps: number): XY[] {
  if (pts.length < 4) return pts;
  let far = 0, fd = 0;
  pts.forEach((p, i) => { const d = dist(p, pts[0]); if (d > fd) { fd = d; far = i; } });
  const a = simplifyPath(pts.slice(0, far + 1), eps), b = simplifyPath([...pts.slice(far), pts[0]], eps);
  return [...a.slice(0, -1), ...b.slice(0, -1)];
}

export type Seg = [XY, XY];

/**
 * The closed region around `p` made by the given segments (ArcSite's "Fill Area - Pick Internal Point").
 * Draws the segments onto a fine grid, floods outward from the tap, traces the edge of what got filled, then snaps the
 * traced outline back onto the real lines and corners so a 12' × 10' box comes back as exactly 120 sq ft.
 * Returns null when the tap isn't inside anything closed (the flood reaches the edge).
 */
export function regionAt(p: XY, segs: Seg[]): XY[] | null {
  if (!segs.length) return null;
  const all = segs.flat(), b = bbox(all);
  if (p[0] <= b.x0 || p[0] >= b.x1 || p[1] <= b.y0 || p[1] >= b.y1) return null;
  const ext = Math.max(b.x1 - b.x0, b.y1 - b.y0), res = Math.max(0.04, ext / 1400), pad = 3 * res;
  const ox = b.x0 - pad, oy = b.y0 - pad, W = Math.ceil((b.x1 - b.x0 + 2 * pad) / res) + 1, H = Math.ceil((b.y1 - b.y0 + 2 * pad) / res) + 1;
  const wall = new Uint8Array(W * H);
  const cell = (q: XY): XY => [Math.floor((q[0] - ox) / res), Math.floor((q[1] - oy) / res)];
  for (const [a, c] of segs) {
    // Bresenham, 8-connected: a 4-connected flood can't slip through it.
    let [x0, y0] = cell(a); const [x1, y1] = cell(c);
    const dx = Math.abs(x1 - x0), dy = -Math.abs(y1 - y0), sx = x0 < x1 ? 1 : -1, sy = y0 < y1 ? 1 : -1;
    let err = dx + dy;
    for (;;) {
      if (x0 >= 0 && y0 >= 0 && x0 < W && y0 < H) wall[y0 * W + x0] = 1;
      if (x0 === x1 && y0 === y1) break;
      const e2 = 2 * err;
      if (e2 >= dy) { err += dy; x0 += sx; }
      if (e2 <= dx) { err += dx; y0 += sy; }
    }
  }
  const [sx0, sy0] = cell(p);
  if (wall[sy0 * W + sx0]) return null;
  const fill = new Uint8Array(W * H), stack = [sy0 * W + sx0];
  fill[sy0 * W + sx0] = 1;
  while (stack.length) {
    const i = stack.pop()!, x = i % W, y = (i - x) / W;
    if (x === 0 || y === 0 || x === W - 1 || y === H - 1) return null; // leaked out: not closed
    for (const j of [i - 1, i + 1, i - W, i + W]) if (!fill[j] && !wall[j]) { fill[j] = 1; stack.push(j); }
  }
  // Marching squares round the filled cells (corner grid). Start at the top-left corner of the first filled cell.
  let start = -1;
  for (let i = 0; i < fill.length; i++) if (fill[i]) { start = i; break; }
  if (start < 0) return null;
  const f = (x: number, y: number) => (x >= 0 && y >= 0 && x < W && y < H ? fill[y * W + x] : 0);
  const sx = start % W, sy = (start - sx) / W;
  let x = sx, y = sy, prev = "", guard = 0;
  const corners: XY[] = [];
  do {
    const st = (f(x - 1, y - 1) ? 1 : 0) + (f(x, y - 1) ? 2 : 0) + (f(x - 1, y) ? 4 : 0) + (f(x, y) ? 8 : 0);
    let dir: string;
    if (st === 1 || st === 5 || st === 13) dir = "U";
    else if (st === 2 || st === 3 || st === 7) dir = "R";
    else if (st === 4 || st === 12 || st === 14) dir = "L";
    else if (st === 8 || st === 10 || st === 11) dir = "D";
    else if (st === 6) dir = prev === "U" ? "L" : "R";
    else if (st === 9) dir = prev === "R" ? "U" : "D";
    else return null;
    if (dir !== prev) corners.push([ox + x * res, oy + y * res]);
    prev = dir;
    if (dir === "U") y--; else if (dir === "D") y++; else if (dir === "L") x--; else x++;
  } while ((x !== sx || y !== sy) && ++guard < 4_000_000);
  if (corners.length < 3) return null;
  let poly = simplifyLoop(corners, res * 1.2);
  // Snap back onto the real geometry: corners (shape points and where lines cross) first, then onto the nearest line.
  const pins: XY[] = [...all];
  for (let i = 0; i < segs.length; i++) for (let j = i + 1; j < segs.length; j++) {
    const q = segIntersect(segs[i][0], segs[i][1], segs[j][0], segs[j][1]);
    if (q) pins.push(q);
  }
  const tol = res * 3;
  poly = poly.map((q) => {
    let best: XY | null = null, bd = tol;
    for (const c of pins) { const d = dist(q, c); if (d < bd) { bd = d; best = c; } }
    if (best) return best;
    let near: XY = q; bd = tol;
    for (const [a, c] of segs) { const r = nearestOnSeg(q, a, c); if (r.d < bd) { bd = r.d; near = r.q; } }
    return near;
  });
  poly = poly.filter((q, i) => dist(q, poly[(i + 1) % poly.length]) > 1e-6);
  poly = simplifyLoop(poly, Math.min(0.02, res / 4));
  return poly.length >= 3 && polyArea(poly) > 0.5 ? poly : null;
}

/** Nearest line straight left, right, up and down from a point (the green distance guides while drawing or moving). */
export function raysToLines(p: XY, segs: Seg[], max = 60) {
  const out: { dir: "L" | "R" | "U" | "D"; to: XY; d: number }[] = [];
  const hit = (dx: number, dy: number) => {
    let best = max, at: XY | null = null;
    const far: XY = [p[0] + dx * max, p[1] + dy * max];
    for (const [a, b] of segs) {
      const q = segIntersect(p, far, a, b);
      if (q) { const d = dist(p, q); if (d > 0.05 && d < best) { best = d; at = q; } }
    }
    return at ? { to: at, d: best } : null;
  };
  for (const [dir, dx, dy] of [["L", -1, 0], ["R", 1, 0], ["U", 0, -1], ["D", 0, 1]] as const) {
    const h = hit(dx, dy);
    if (h) out.push({ dir, ...h });
  }
  return out;
}

export type Snap = { p: XY; guides: Seg[]; on?: "point" | "line" | "angle" };
/**
 * Where a point being drawn lands (ArcSite snapping): onto an existing corner, else lined up with the last point at
 * 0/45/90°, with the length rounded to whole feet (half feet zoomed right in), else onto a nearby line, else the grid.
 * Lines up with other corners straight across or up and down too, and returns those green guide lines.
 */
export function snapPoint(raw: XY, opts: { last?: XY | null; pts: XY[]; segs: Seg[]; tolFt: number; step: number; free?: boolean }): Snap {
  const { last, pts, segs, tolFt, step } = opts;
  if (opts.free) return { p: raw, guides: [] };
  let best: XY | null = null, bd = tolFt * 1.2;
  for (const c of pts) { const d = dist(raw, c); if (d < bd) { bd = d; best = c; } }
  if (best) return { p: best, guides: [], on: "point" };
  const guides: Seg[] = [];
  if (last) {
    const v = sub(raw, last), len = Math.hypot(v[0], v[1]);
    if (len < 1e-6) return { p: last, guides };
    const ang = Math.atan2(v[1], v[0]), snapA = Math.round(ang / (Math.PI / 4)) * (Math.PI / 4);
    // within 7° of a straight or 45° line: lock to it
    if (Math.abs(ang - snapA) < (7 * Math.PI) / 180) {
      const ux = Math.round(Math.cos(snapA) * 1e9) / 1e9, uy = Math.round(Math.sin(snapA) * 1e9) / 1e9;
      let L = Math.max(step, Math.round((v[0] * ux + v[1] * uy) / step) * step);
      let p: XY = [last[0] + ux * L, last[1] + uy * L];
      // Straight across or up/down: also line up with another corner on the free axis when it's close.
      if (Math.abs(uy) < 1e-9 || Math.abs(ux) < 1e-9) {
        const axis = Math.abs(uy) < 1e-9 ? 0 : 1;
        let ad = tolFt, hit: XY | null = null;
        for (const c of pts) { const d = Math.abs(c[axis] - raw[axis]); if (d < ad && dist(c, last) > 1e-6) { ad = d; hit = c; } }
        if (hit) {
          L = Math.abs(hit[axis] - last[axis]);
          p = axis === 0 ? [hit[0], last[1]] : [last[0], hit[1]];
          guides.push([hit, p]);
        }
      }
      return { p, guides, on: "angle" };
    }
    // Free angle: keep the direction, round the length
    const L = Math.max(step, Math.round(len / step) * step);
    return { p: [last[0] + (v[0] / len) * L, last[1] + (v[1] / len) * L], guides };
  }
  let near: XY | null = null; bd = tolFt * 0.8;
  for (const [a, b] of segs) { const r = nearestOnSeg(raw, a, b); if (r.d < bd) { bd = r.d; near = r.q; } }
  if (near) return { p: near, guides, on: "line" };
  return { p: [Math.round(raw[0] / step) * step, Math.round(raw[1] / step) * step], guides };
}

/** Lines up a moved point/box edge with other corners (within tol) on x and y separately. Returns the nudge and guides. */
export function alignNudge(ptsMoving: XY[], pts: XY[], tolFt: number): { dx: number; dy: number; guides: Seg[] } {
  let bx = tolFt, by = tolFt, dx = 0, dy = 0;
  let gx: Seg | null = null, gy: Seg | null = null;
  for (const m of ptsMoving) for (const c of pts) {
    const ex = c[0] - m[0], ey = c[1] - m[1];
    if (Math.abs(ex) < bx) { bx = Math.abs(ex); dx = ex; gx = [c, [c[0], m[1]]]; }
    if (Math.abs(ey) < by) { by = Math.abs(ey); dy = ey; gy = [c, [m[0], c[1]]]; }
  }
  const guides: Seg[] = [];
  if (gx) guides.push([gx[0], [gx[1][0], gx[1][1] + dy]]);
  if (gy) guides.push([gy[0], [gy[1][0] + dx, gy[1][1]]]);
  return { dx, dy, guides };
}

/** Rotates points around a centre by `rad` (screen-clockwise because y runs down). */
export function rotateAround(pts: XY[], c: XY, rad: number): XY[] {
  const cos = Math.cos(rad), sin = Math.sin(rad);
  return pts.map(([x, y]) => [c[0] + (x - c[0]) * cos - (y - c[1]) * sin, c[1] + (x - c[0]) * sin + (y - c[1]) * cos]);
}

/**
 * Sets one side to an exact length (typed on the number pad). Everything at or past that side's far end, measured along
 * the side, moves with it: on a rectangle the whole far side moves, so it stays a rectangle.
 */
export function setEdgeLength(pts: XY[], k: number, closed: boolean, len: number): XY[] {
  const n = pts.length, a = pts[k], b = pts[(k + 1) % n], cur = dist(a, b);
  if (cur < 1e-9 || len <= 0) return pts;
  const u: XY = [(b[0] - a[0]) / cur, (b[1] - a[1]) / cur], d = len - cur, pb = (b[0] - a[0]) * u[0] + (b[1] - a[1]) * u[1];
  if (!closed) {
    // an open line: the far end and everything after it moves
    return pts.map((q, i) => (i > k ? [q[0] + u[0] * d, q[1] + u[1] * d] : q));
  }
  return pts.map((q, i) => {
    if (i === k) return q;
    const pr = (q[0] - a[0]) * u[0] + (q[1] - a[1]) * u[1];
    return i === (k + 1) % n || pr >= pb - 1e-6 ? [q[0] + u[0] * d, q[1] + u[1] * d] : q;
  });
}

/** Moves one side straight out or in by `off` feet (ArcSite's diamond on the middle of a side). */
export function pushEdge(pts: XY[], k: number, off: number): XY[] {
  const n = pts.length, a = pts[k], b = pts[(k + 1) % n], L = dist(a, b);
  if (L < 1e-9) return pts;
  const nx = -(b[1] - a[1]) / L, ny = (b[0] - a[0]) / L;
  return pts.map((q, i) => (i === k || i === (k + 1) % n ? [q[0] + nx * off, q[1] + ny * off] : q));
}
export function edgeNormal(a: XY, b: XY): XY { const L = dist(a, b) || 1; return [-(b[1] - a[1]) / L, (b[0] - a[0]) / L]; }

/** A custom shape's drawing (Settings › Drawing shapes) as parts in feet around its middle, with its width and length. */
export function symbolOf(data: DrawingData): { w: number; h: number; parts: SymbolPart[] } {
  const fr = makeFrame(data.origin ?? data.center);
  const shapes = data.shapes.filter((s) => s.points.length && s.category !== "dimension");
  const all = shapes.flatMap((s) => s.points.map(fr.toFt));
  if (!all.length) return { w: 0, h: 0, parts: [] };
  const b = bbox(all), cx = (b.x0 + b.x1) / 2, cy = (b.y0 + b.y1) / 2, r2 = (n: number) => Math.round(n * 1000) / 1000;
  return {
    w: r2(b.x1 - b.x0), h: r2(b.y1 - b.y0),
    parts: shapes.map((s) => ({ kind: s.kind, category: s.category, pts: s.points.map((p) => { const q = fr.toFt(p); return [r2(q[0] - cx), r2(q[1] - cy)] as [number, number]; }),
      ...(s.kind === "text" ? { label: s.label.slice(0, 60) } : {}), ...(s.color ? { color: s.color } : {}), ...(s.dash ? { dash: s.dash } : {}) })),
  };
}

/**
 * Freehand Forms (David 2026-12-09: "closing shapes with free form not working"): does this stroke make a closed shape?
 * Returns the loop's points, or null for an open line. It closes when the stroke
 *  - ends near where it started (within `tol` feet),
 *  - crosses over itself near the start (drawn a little past the start), or
 *  - ends near an early part of the stroke / starts near a late part (a short tail at either end is trimmed off).
 * The loop has to hold most of the stroke, so a line with a small curl at one end stays a line.
 */
export function closeStroke(pts: XY[], tol: number): XY[] | null {
  const n = pts.length;
  if (n < 4) return null;
  const cum = [0];
  for (let i = 1; i < n; i++) cum.push(cum[i - 1] + dist(pts[i - 1], pts[i]));
  const L = cum[n - 1];
  if (L < tol * 2.5) return null;
  const a = pts[0], b = pts[n - 1];
  const big = (from: number, to: number) => cum[to] - cum[from] >= L * 0.6;
  // 1. drew past the start: the end of the stroke crosses its beginning (the bit past the crossing is dropped)
  for (let i = n - 2; i >= 1 && cum[i] >= L * 0.4; i--) {
    for (let j = 0; j < i - 1 && cum[j] <= L * 0.6; j++) {
      const x = segIntersect(pts[j], pts[j + 1], pts[i], pts[i + 1]);
      if (x && big(j + 1, i)) return [x, ...pts.slice(j + 1, i + 1)];
    }
  }
  // 2. ended near the start, or near an early part (started with a tail), or started near a late part (finished with a
  //    tail): whichever join is shortest, so a stroke drawn a little past the start doesn't get a straight line across
  let best: XY[] | null = dist(a, b) <= tol ? pts : null, bd = best ? dist(a, b) : Infinity;
  for (let j = 1; j < n - 1 && cum[j] <= L * 0.4; j++) { const d = dist(pts[j], b); if (d <= tol && d < bd - 1e-9 && big(j, n - 1)) { best = pts.slice(j); bd = d; } }
  for (let i = n - 2; i > 0 && cum[i] >= L * 0.6; i--) { const d = dist(pts[i], a); if (d <= tol && d < bd - 1e-9 && big(0, i)) { best = pts.slice(0, i + 1); bd = d; } }
  return best;
}

/** Points round a circle (centre, radius in feet), starting at the top and going clockwise on screen. */
export function circlePoints(c: XY, r: number, n = 48): XY[] {
  return Array.from({ length: n }, (_, i) => { const t = (i / n) * Math.PI * 2; return [c[0] + r * Math.sin(t), c[1] - r * Math.cos(t)] as XY; });
}

// ───── Arcs (David 2026-12-15) ─────
// A curved side is saved as real points along a circle (one every 3°, at least 12), so every measurement, fill, hole, turf roll,
// quote picture and 3D model uses the true curve without knowing about arcs. Shape.arcPts lists which point numbers are
// those in-between points; the rest are the corners. `h` is how far the curve's middle stands off the straight line
// between its two corners (feet; + is to the left of corner a → b on screen, i.e. along edgeNormal(a, b)).

/** The points strictly between corners a and b on a circular arc that bulges `h` feet from the straight side. */
export function arcPoints(a: XY, b: XY, h: number): XY[] {
  const c = dist(a, b);
  if (c < 1e-6 || Math.abs(h) < 1e-3) return [];
  const phi = 2 * Math.atan((2 * h) / c), R = (c * c / 4 + h * h) / (2 * h);
  const n = Math.max(12, Math.min(72, Math.ceil(Math.abs(2 * phi) / (Math.PI / 60))));
  const u: XY = [(b[0] - a[0]) / c, (b[1] - a[1]) / c], nr = edgeNormal(a, b), M: XY = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
  const C: XY = [M[0] + nr[0] * (h - R), M[1] + nr[1] * (h - R)], out: XY[] = [];
  for (let i = 1; i < n; i++) {
    const t = -phi + (2 * phi * i) / n, cs = R * Math.cos(t), sn = R * Math.sin(t);
    out.push([C[0] + nr[0] * cs + u[0] * sn, C[1] + nr[1] * cs + u[1] * sn]);
  }
  return out;
}
/** How long the curve is (the arc, not the straight line under it). */
export function arcLength(c: number, h: number) {
  if (c < 1e-9) return 0;
  if (Math.abs(h) < 1e-6) return c;
  const phi = 2 * Math.atan((2 * Math.abs(h)) / c), R = (c * c / 4 + h * h) / (2 * Math.abs(h));
  return 2 * R * phi;
}
/** The bulge that gives a curve of length L over a straight side c (L ≤ c is straight). Up to a half circle and beyond. */
export function bulgeForLength(c: number, L: number) {
  if (L <= c + 1e-6) return 0;
  let lo = 0, hi = c / 2;
  while (arcLength(c, hi) < L && hi < c * 50) hi *= 2;
  for (let i = 0; i < 60; i++) { const m = (lo + hi) / 2; if (arcLength(c, m) < L) lo = m; else hi = m; }
  return (lo + hi) / 2;
}
/** Which point numbers are corners (everything not in arcPts). */
export function cornerIdx(n: number, arcPts?: number[] | null): number[] {
  if (!arcPts?.length) return Array.from({ length: n }, (_, i) => i);
  const set = new Set(arcPts);
  const out: number[] = [];
  for (let i = 0; i < n; i++) if (!set.has(i)) out.push(i);
  return out;
}
export type Side = { k: number; a: number; b: number; inner: number[]; h: number; len: number; apex: XY };
/** The signed bulge of a curved side, read off its in-between points (the furthest one from the straight side). */
function bulgeOf(A: XY, B: XY, inner: XY[]) {
  const nr = edgeNormal(A, B);
  let h = 0;
  for (const q of inner) { const d = (q[0] - A[0]) * nr[0] + (q[1] - A[1]) * nr[1]; if (Math.abs(d) > Math.abs(h)) h = d; }
  return h;
}
/** The sides of a line or outline, corner to corner: straight ones and curved ones (with their length and middle). */
export function sidesOf(pts: XY[], closed: boolean, arcPts?: number[] | null): Side[] {
  const n = pts.length, cs = cornerIdx(n, arcPts), out: Side[] = [];
  if (cs.length < 1 || n < 2) return out;
  const count = closed && cs.length >= 2 ? cs.length : cs.length - 1;
  for (let k = 0; k < count; k++) {
    const a = cs[k], b = cs[(k + 1) % cs.length];
    const inner: number[] = [];
    for (let i = a + 1; i !== (b === 0 ? n : b) && i < n; i++) inner.push(i);
    const A = pts[a], B = pts[b], c = dist(A, B), h = inner.length ? bulgeOf(A, B, inner.map((i) => pts[i])) : 0, nr = edgeNormal(A, B);
    out.push({ k, a, b, inner, h, len: inner.length ? arcLength(c, h) : c, apex: [(A[0] + B[0]) / 2 + nr[0] * h, (A[1] + B[1]) / 2 + nr[1] * h] });
  }
  return out;
}
/** Rebuilds a line from its corners, with side k bent by h (others keep their curves). Returns the points and arcPts. */
export function bendSide(pts: XY[], closed: boolean, arcPts: number[] | null | undefined, k: number, h: number): { pts: XY[]; arcPts: number[] } {
  const sides = sidesOf(pts, closed, arcPts), cs = cornerIdx(pts.length, arcPts), out: XY[] = [], arcs: number[] = [];
  cs.forEach((ci, j) => {
    out.push(pts[ci]);
    const s = sides[j];
    if (!s) return;
    const mid = s.k === k ? arcPoints(pts[s.a], pts[s.b], h) : s.inner.map((i) => pts[i]);
    for (const q of mid) { arcs.push(out.length); out.push(q); }
  });
  return { pts: out, arcPts: arcs };
}
/**
 * After corners move (a corner dragged, a side pushed or typed, the shape turned, stretched or flipped), every curved
 * side is redrawn as a true arc through its corners. It keeps its old bend for its size; the in-between points only
 * say which way it now bows (so a flipped shape bows the flipped way).
 */
export function refitArcs(before: XY[], after: XY[], closed: boolean, arcPts?: number[] | null): XY[] {
  if (!arcPts?.length || before.length !== after.length) return after;
  const out = after.slice();
  for (const s of sidesOf(before, closed, arcPts)) {
    if (!s.inner.length) continue;
    const A0 = before[s.a], B0 = before[s.b], A = after[s.a], B = after[s.b], c0 = dist(A0, B0), c = dist(A, B);
    if (c0 < 1e-9 || c < 1e-9) continue;
    const same = s.inner.every((i) => before[i][0] === after[i][0] && before[i][1] === after[i][1]);
    const sign = same ? Math.sign(s.h) : Math.sign(bulgeOf(A, B, s.inner.map((i) => after[i]))) || Math.sign(s.h);
    const mid = arcPoints(A, B, sign * Math.abs(s.h) * (c / c0));
    if (mid.length !== s.inner.length) continue;
    s.inner.forEach((i, j) => { out[i] = mid[j]; });
  }
  return out;
}

/** Where two segments cross: the share along each (both 0..1), or null */
export function segCross(a: XY, b: XY, c: XY, d: XY): { t: number; u: number } | null {
  const r = sub(b, a), s = sub(d, c), den = r[0] * s[1] - r[1] * s[0];
  if (Math.abs(den) < 1e-12) return null;
  const q = sub(c, a), t = (q[0] * s[1] - q[1] * s[0]) / den, u = (q[0] * r[1] - q[1] * r[0]) / den;
  const e = 1e-7;
  return t >= -e && t <= 1 + e && u >= -e && u <= 1 + e ? { t: Math.min(1, Math.max(0, t)), u: Math.min(1, Math.max(0, u)) } : null;
}
/** What the Cut tool takes off: `gone` is the piece (red while the finger is down), `keep` the pieces left (each with its curved points). */
export type TrimCut = { gone: XY[]; keep: { pts: XY[]; arcPts: number[] }[]; whole: boolean };
/**
 * Cut tool (rep request 2026-12-15, like ArcSite's Trim): the piece of a line or outline under the finger, out to the
 * nearest place another line crosses it (or it crosses itself) or the nearest corner, on each side. A side with
 * nothing crossing it comes off corner to corner; an overshoot past a crossing comes off from the crossing to its end.
 * A closed outline that loses a piece becomes an open line. `seg`/`t`: the segment tapped and how far along it.
 */
export function trimAt(pts: XY[], closed: boolean, arcPts: number[] | null | undefined, seg: number, t: number, others: Seg[], noCorners = false): TrimCut | null {
  const n = pts.length, N = closed ? n : n - 1;
  if (n < 2 || N < 1) return null;
  const P = (i: number) => pts[((i % n) + n) % n];
  const breaks: number[] = [];
  // corners (curved sides' in-between points aren't corners; a circle has none)
  if (!noCorners) for (const c of cornerIdx(n, arcPts)) if (closed || (c > 0 && c < n - 1)) breaks.push(c);
  for (let i = 0; i < N; i++) {
    const a = P(i), b = P(i + 1);
    for (const [c, d] of others) { const x = segCross(a, b, c, d); if (x) breaks.push(i + x.t); }
    // the line crossing itself (not where neighbouring segments meet)
    for (let j = 0; j < N; j++) {
      if (Math.abs(i - j) <= 1 || (closed && Math.abs(i - j) === N - 1)) continue;
      const x = segCross(a, b, P(j), P(j + 1)); if (x && x.t > 1e-6 && x.t < 1 - 1e-6) breaks.push(i + x.t);
    }
  }
  const at = (u: number): XY => { const w = closed ? ((u % N) + N) % N : Math.min(N, Math.max(0, u)), i = Math.min(Math.floor(w), N - 1), f = w - i, a = P(i), b = P(i + 1); return [a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f]; };
  const arcs = new Set(arcPts ?? []);
  /** The path from u0 to u1 (u1 > u0; past N wraps round a closed outline) */
  const run = (u0: number, u1: number) => {
    const out: XY[] = [at(u0)], arc: number[] = [];
    for (let k = Math.floor(u0) + 1; k < u1 - 1e-6; k++) { if (k <= u0 + 1e-6) continue; if (arcs.has(((k % n) + n) % n)) arc.push(out.length); out.push(P(k)); }
    const end = at(u1); if (dist(end, out[out.length - 1]) > 1e-9 || out.length === 1) out.push(end);
    return { pts: out, arcPts: arc };
  };
  const len = (q: XY[]) => q.reduce((s, p, i) => (i ? s + dist(q[i - 1], p) : 0), 0);
  const u = seg + Math.min(1, Math.max(0, t)), e = 1e-6;
  const uniq = [...new Set(breaks.map((b) => Math.round(b * 1e7) / 1e7))].sort((x, y) => x - y);
  if (!closed) {
    const inner = uniq.filter((b) => b > e && b < N - e);
    const lo = Math.max(0, ...inner.filter((b) => b < u - e)), hi = Math.min(N, ...inner.filter((b) => b > u + e));
    if (lo <= e && hi >= N - e) return { gone: pts.slice(), keep: [], whole: true };
    const keep = [lo > e ? run(0, lo) : null, hi < N - e ? run(hi, N) : null].filter((k): k is { pts: XY[]; arcPts: number[] } => !!k && len(k.pts) > 0.05);
    return { gone: run(lo, hi).pts, keep, whole: !keep.length };
  }
  const cyc = uniq.map((b) => (b >= N - e ? 0 : b)).filter((b, i, a) => a.indexOf(b) === i);
  if (cyc.length < 2) return { gone: [...pts, pts[0]], keep: [], whole: true };
  const below = cyc.filter((b) => b < u - e), above = cyc.filter((b) => b > u + e);
  const lo = below.length ? Math.max(...below) : Math.max(...cyc) - N, hi = above.length ? Math.min(...above) : Math.min(...cyc) + N;
  const keep = run(hi, lo + N);
  return { gone: run(lo, hi).pts, keep: len(keep.pts) > 0.05 ? [keep] : [], whole: len(keep.pts) <= 0.05 };
}
