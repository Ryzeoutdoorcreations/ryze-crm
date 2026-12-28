/**
 * The plain pictures the realistic ones are painted from (David 2026-12-26): where the camera stands for the "3D view" and the
 * "Top view", and where every measurement lands on the picture. The numbers come from the drawing, never from the AI.
 */
import * as THREE from "three";
import { categoryOf, isOutline, type Shape } from "@/lib/site-drawing";
import { GUIDE_H, GUIDE_W, type RenderLabel, type RenderView } from "@/lib/realistic";
import { dist, fmtFt, pointInPoly, polyArea, type XY } from "./geometry";

/** A design standing in the yard (pergola, kitchen, fire pit): its words and the top of it. */
export type Tag = { text: string; sub?: string; at: [number, number, number] };

/** The side the pictures are taken from (pointing from the house into the yard), and the house wall that faces it. */
export type Front = { dir: XY; wall: [XY, XY] | null };
/** A bit of the design the customer should see, and how much it counts. */
export type Spot = { p: XY; w: number };
/** Something tall that hides what's behind it: a stretch of wall `h` feet high. */
export type Block = { a: XY; b: XY; h: number };

/** How much of the design (0..1) a camera out in direction `dir`, looking down at `pitch` degrees, can see past the house, walls and trees. */
export function seenFrom(dir: XY, pitch: number, spots: Spot[], blocks: Block[]) {
  const up = Math.tan((pitch * Math.PI) / 180);
  let all = 0, seen = 0;
  for (const { p, w } of spots) {
    all += w;
    // walking from the spot towards the camera: does the line of sight clear every wall it crosses?
    if (!blocks.some(({ a, b, h }) => {
      const ex = b[0] - a[0], ez = b[1] - a[1], det = ex * dir[1] - ez * dir[0];
      if (Math.abs(det) < 1e-9) return false;
      const t = (ex * (a[1] - p[1]) - ez * (a[0] - p[0])) / det, u = (dir[0] * (a[1] - p[1]) - dir[1] * (a[0] - p[0])) / det;
      return t > 0.05 && u >= 0 && u <= 1 && t * up < h;
    })) seen += w;
  }
  return all ? seen / all : 1;
}

/** The house wall the yard is on: the one that sees the most of the design (David 2026-12-27: it used to be the longest, which could be the side of the house). No house: from the bottom of the drawing. */
export function facingYard(houses: XY[][], spots: Spot[]): Front {
  let best: (Front & { score: number }) | null = null;
  const all = spots.reduce((n, s) => n + s.w, 0);
  for (const h of all ? houses : []) for (let i = 0; i < h.length; i++) {
    const a = h[i], b = h[(i + 1) % h.length], L = dist(a, b);
    if (L < 4) continue;
    let n: XY = [-(b[1] - a[1]) / L, (b[0] - a[0]) / L];
    const mid: XY = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
    if (pointInPoly([mid[0] + n[0] * 0.5, mid[1] + n[1] * 0.5], h)) n = [-n[0], -n[1]];
    // the part of the design out in front of the whole house on this side; a longer wall settles a tie
    const edge = Math.max(...h.map((q) => q[0] * n[0] + q[1] * n[1])) - 0.5;
    const score = spots.reduce((m, { p, w }) => m + (p[0] * n[0] + p[1] * n[1] > edge ? w : 0), 0) / all + Math.min(0.05, L / 4000);
    if (!best || score > best.score) best = { dir: n, wall: [a, b], score };
  }
  return best ? { dir: best.dir, wall: best.wall } : { dir: [0, 1], wall: null };
}

/** Where the 3D picture is taken from: round the yard from square on, the spot that sees the most of the design. Square on and lower win when it's close. */
export function bestAngle(front: Front, spots: Spot[], blocks: Block[]): { dir: XY; pitch: number } {
  let best = { dir: front.dir, pitch: 28, score: -Infinity };
  for (const pitch of [28, 36, 44]) for (let k = -6; k <= 6; k++) {
    const r = (k * Math.PI) / 12, dir: XY = [front.dir[0] * Math.cos(r) - front.dir[1] * Math.sin(r), front.dir[0] * Math.sin(r) + front.dir[1] * Math.cos(r)];
    const score = seenFrom(dir, pitch, spots, blocks) - (pitch - 28) * 0.006 - Math.abs(k) * 0.012;
    if (score > best.score + 1e-9) best = { dir, pitch, score };
  }
  return { dir: best.dir, pitch: best.pitch };
}

/** A camera at the view's angle ("top" = straight down with the house at the top of the picture; David 2026-12-26), as close as it can be with all of `pts` (the design) in the picture. */
export function fitCamera(pts: THREE.Vector3[], front: Front, angle: { dir: XY; pitch: number }, view: RenderView, ext: number) {
  const top = view === "top";
  // straight down from high up with a long lens, so walls and roofs don't lean outwards
  const cam = new THREE.PerspectiveCamera(top ? 16 : 36, GUIDE_W / GUIDE_H, top ? ext * 0.2 : 0.5, ext * 14);
  if (top) cam.up.set(-front.dir[0], 0, -front.dir[1]);
  if (!pts.length) pts = [new THREE.Vector3(-15, 0, -15), new THREE.Vector3(15, 0, 15)];
  const pitch = (angle.pitch * Math.PI) / 180;
  const back = top ? new THREE.Vector3(0, 1, 0) : new THREE.Vector3(angle.dir[0] * Math.cos(pitch), Math.sin(pitch), angle.dir[1] * Math.cos(pitch));
  const target = new THREE.Box3().setFromPoints(pts).getCenter(new THREE.Vector3());
  const look = (d: number) => { cam.position.copy(target).addScaledVector(back, d); cam.lookAt(target); cam.updateMatrixWorld(); };
  const span = () => {
    const b = { x0: Infinity, x1: -Infinity, y0: Infinity, y1: -Infinity, ok: true };
    for (const p of pts) {
      if (p.clone().applyMatrix4(cam.matrixWorldInverse).z > -1) { b.ok = false; continue; }
      const q = p.clone().project(cam); b.x0 = Math.min(b.x0, q.x); b.x1 = Math.max(b.x1, q.x); b.y0 = Math.min(b.y0, q.y); b.y1 = Math.max(b.y1, q.y);
    }
    return b;
  };
  const most = ext * (top ? 12 : 6);
  let d = most;
  for (let round = 0; round < 5; round++) {
    let lo = 5, hi = most;
    for (let k = 0; k < 22; k++) { d = (lo + hi) / 2; look(d); const b = span(); if (b.ok && b.x1 - b.x0 <= 1.8 && b.y1 - b.y0 <= 1.7) hi = d; else lo = d; }
    d = hi; look(d);
    const b = span(), half = Math.tan((cam.fov * Math.PI) / 360) * d;
    target.addScaledVector(new THREE.Vector3().setFromMatrixColumn(cam.matrixWorld, 0), ((b.x0 + b.x1) / 2) * half * cam.aspect);
    target.addScaledVector(new THREE.Vector3().setFromMatrixColumn(cam.matrixWorld, 1), ((b.y0 + b.y1) / 2) * half);
  }
  look(d);
  return cam;
}

/** Width and length when the outline is a rectangle (within a few inches), else null. */
export function rectOf(pts: XY[]): [number, number] | null {
  if (pts.length !== 4) return null;
  const e = pts.map((p, i) => dist(p, pts[(i + 1) % 4]));
  if (Math.abs(e[0] - e[2]) > 0.5 || Math.abs(e[1] - e[3]) > 0.5 || Math.abs(dist(pts[0], pts[2]) - dist(pts[1], pts[3])) > 0.5) return null;
  return [e[0], e[1]];
}

const segDist = ([x, z]: XY, a: XY, b: XY) => { const dx = b[0] - a[0], dz = b[1] - a[1], t = Math.max(0, Math.min(1, ((x - a[0]) * dx + (z - a[1]) * dz) / (dx * dx + dz * dz || 1))); return Math.hypot(a[0] + dx * t - x, a[1] + dz * t - z); };
/** The roomiest spot on a surface, so its name doesn't land on the pool or patio cut out of it. */
export function roomiest(pieces: XY[][][]): XY | null {
  let best: { p: XY; d: number } | null = null;
  for (const [outer, ...holes] of pieces) {
    const xs = outer.map((p) => p[0]), zs = outer.map((p) => p[1]), x0 = Math.min(...xs), x1 = Math.max(...xs), z0 = Math.min(...zs), z1 = Math.max(...zs), N = 21;
    for (let i = 0; i < N; i++) for (let j = 0; j < N; j++) {
      const p: XY = [x0 + ((i + 0.5) / N) * (x1 - x0), z0 + ((j + 0.5) / N) * (z1 - z0)];
      if (!pointInPoly(p, outer) || holes.some((h) => pointInPoly(p, h))) continue;
      let d = Infinity;
      for (const r of [outer, ...holes]) for (let k = 0; k < r.length; k++) d = Math.min(d, segDist(p, r[k], r[(k + 1) % r.length]));
      if (!best || d > best.d + 1e-6) best = { p, d };
    }
  }
  return best?.p ?? null;
}

const ftText = (n: number) => (n >= 30 ? `${Math.round(n)}'` : fmtFt(n));
const SHORT: Record<string, string> = { cutout: "Pool", area_other: "", planter: "Planter", gravel: "Rock", patio: "Covered patio", curbing: "Curbing", wall: "Wall", fence: "Fence", structure: "Wall", feature: "" };

/** Every label for one picture: names with sizes, arrows with lengths. Things hidden behind the house or a wall are left out. */
export function yardLabels({ shapes, ft, houses, front, netOf, groundAt, names, tags, camera, yard }: {
  shapes: Shape[]; ft: Map<string, XY[]>; houses: XY[][]; front: Front; netOf: (s: Shape, pts: XY[]) => XY[][][]; groundAt: (x: number, z: number) => number;
  names: { of: (s: Shape) => string; symbol: (s: Shape) => string | null }; tags: Tag[]; camera: THREE.PerspectiveCamera; yard: THREE.Object3D;
}): RenderLabel[] {
  const out: { l: RenderLabel; rank: number }[] = [], ray = new THREE.Raycaster(), used = new Set<string>();
  const at = (p: THREE.Vector3): XY | null => { if (p.clone().applyMatrix4(camera.matrixWorldInverse).z > -0.5) return null; const q = p.clone().project(camera); return [(q.x + 1) / 2, (1 - q.y) / 2]; };
  const inside = (p: XY | null): p is XY => !!p && p[0] > 0.01 && p[0] < 0.99 && p[1] > 0.01 && p[1] < 0.99;
  const seen = (p: THREE.Vector3) => {
    const dir = p.clone().sub(camera.position), far = dir.length(); ray.set(camera.position, dir.normalize()); ray.far = far - 1.5;
    return !ray.intersectObject(yard, true).some((h) => (h.object as THREE.Mesh).isMesh && [(h.object as THREE.Mesh).material].flat().every((m) => m.visible));
  };
  const pill = (text: string, sub: string | undefined, p: THREE.Vector3, rank: number, once = true) => {
    const q = at(p), key = `${text}|${sub ?? ""}`;
    if (!text || !inside(q) || (once && used.has(key)) || !seen(p)) return;
    used.add(key); out.push({ l: { t: "pill", text, ...(sub ? { sub } : {}), x: q[0], y: q[1] }, rank });
  };
  const arrow = (text: string, a: XY, b: XY, y: number, rank: number) => {
    const p = at(new THREE.Vector3(a[0], y, a[1])), q = at(new THREE.Vector3(b[0], y, b[1]));
    if (!inside(p) || !inside(q) || Math.hypot((p[0] - q[0]) * 1.5, p[1] - q[1]) < 0.1 || !seen(new THREE.Vector3((a[0] + b[0]) / 2, y, (a[1] + b[1]) / 2))) return;
    out.push({ l: { t: "arrow", text, x1: p[0], y1: p[1], x2: q[0], y2: q[1] }, rank });
  };
  const mix = (a: XY, b: XY, t: number): XY => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];

  for (const t of tags) pill(t.text, t.sub, new THREE.Vector3(...t.at), 900, false);
  if (houses.length && front.wall) arrow(`House ${ftText(dist(...front.wall))}`, front.wall[0], front.wall[1], 9.6, 800);
  for (const s of shapes) {
    const pts = ft.get(s.id)!, k = names.of(s);
    // measurements the rep drew
    if (k === "dimension" && pts.length >= 2) { arrow(ftText(dist(pts[0], pts[pts.length - 1])), pts[0], pts[pts.length - 1], 0.25, 700); continue; }
    if (s.kind === "text" || s.design || isOutline(k) || ["house", "reference", "reference_line", "demo", "drip", "door", "kitchen3d", "dimension"].includes(k)) continue;
    const name = SHORT[k] ?? categoryOf(k).label.replace(/ \(.*\)$/, "").replace(/ \/.*$/, "");
    if (s.kind === "area" && pts.length > 2) {
      const pieces = netOf(s, pts), spot = roomiest(pieces), sqft = pieces.reduce((n, [o, ...hs]) => n + polyArea(o) - hs.reduce((m, h) => m + polyArea(h), 0), 0), r = rectOf(pts), cut = pieces.length > 1 || (pieces[0]?.length ?? 1) > 1;
      if (!spot || sqft < 12) continue;
      const roof = k === "patio" || k === "pergola" ? 11 : 0, y = roof || groundAt(...spot) + 0.25;
      pill(name || "Area", r && !cut ? `${ftText(r[0])} × ${ftText(r[1])}` : `${Math.round(s.override ?? sqft).toLocaleString("en-US")} sq ft`, new THREE.Vector3(spot[0], y, spot[1]), 100 + Math.min(500, sqft / 4), false);
      // both sides of a rectangle, set in a little so they read as this area's
      if (r && !roof) {
        const t = cut ? 0.05 : 0.16;
        arrow(ftText(r[0]), mix(pts[0], pts[3], t), mix(pts[1], pts[2], t), y, 60 + Math.min(30, r[0] / 4));
        arrow(ftText(r[1]), mix(pts[1], pts[0], t), mix(pts[2], pts[3], t), y, 60 + Math.min(30, r[1] / 4));
      }
    } else if (s.kind === "line" && pts.length > 1) {
      const len = pts.slice(1).reduce((n, p, i) => n + dist(pts[i], p), 0);
      if (len < 4) continue;
      const h = k === "fence" || k === "structure" ? 6.2 : k === "wall" ? (s.wallH ?? 24) / 12 + 0.2 : 0.4, i = Math.floor((pts.length - 1) / 2), m = mix(pts[i], pts[i + 1], 0.5);
      pill(name || "Edge", ftText(len), new THREE.Vector3(m[0], h, m[1]), 50);
    } else if (s.kind === "count" && k !== "tree" && k !== "light") {
      const text = names.symbol(s) ?? s.label.trim().slice(0, 30);
      for (const [x, z] of pts.slice(0, 1)) pill(text, undefined, new THREE.Vector3(x, groundAt(x, z) + 3.5, z), 90);
    }
  }
  return out.sort((a, b) => b.rank - a.rank).slice(0, 40).map((x) => x.l);
}

type Box = [number, number, number, number];
/** Draws the measurements on a picture: black rounded tags with white words, white arrows. Most important first; ones that would cover another are moved or left out. `scale` makes them bigger for a phone screen. */
export function drawLabels(ctx: CanvasRenderingContext2D, W: number, H: number, labels: RenderLabel[], scale = 1) {
  const S = Math.round((W / 62) * scale), taken: Box[] = [], font = (n: number, w = 700) => `${w} ${n}px system-ui, -apple-system, "Segoe UI", sans-serif`;
  const hits = (b: Box) => b[0] < 4 || b[1] < 4 || b[2] > W - 4 || b[3] > H - 4 || taken.some((t) => b[0] < t[2] + 4 && b[2] > t[0] - 4 && b[1] < t[3] + 4 && b[3] > t[1] - 4);
  const tag = (cx: number, cy: number, rows: [string, number][], w: number, h: number) => {
    ctx.fillStyle = "rgba(10,10,12,.86)"; ctx.beginPath(); ctx.roundRect(cx - w / 2, cy - h / 2, w, h, S * 0.45); ctx.fill();
    ctx.fillStyle = "#fff"; ctx.textAlign = "center"; ctx.textBaseline = "middle";
    let y = cy - h / 2 + S * 0.35;
    for (const [text, size] of rows) { ctx.font = font(size); ctx.fillText(text, cx, y + size * 0.62); y += size * 1.25; }
    taken.push([cx - w / 2, cy - h / 2, cx + w / 2, cy + h / 2]);
  };
  const sizeOf = (rows: [string, number][]) => { let w = 0, h = S * 0.6; for (const [t, n] of rows) { ctx.font = font(n); w = Math.max(w, ctx.measureText(t).width); h += n * 1.25; } return [w + S * 1.1, h]; };
  const lines: (() => void)[] = [], tags: (() => void)[] = [];
  for (const l of labels) {
    if (l.t === "pill") {
      const rows: [string, number][] = [[l.text, S], ...(l.sub ? [[l.sub, S * 0.92] as [string, number]] : [])], [w, h] = sizeOf(rows), x = Math.min(W - w / 2 - 6, Math.max(w / 2 + 6, l.x * W)), y0 = l.y * H;
      const y = [0, -0.7, 0.7, -1.3, 1.3].map((k) => y0 + k * h).find((v) => !hits([x - w / 2, v - h / 2, x + w / 2, v + h / 2]));
      if (y === undefined) continue;
      taken.push([x - w / 2, y - h / 2, x + w / 2, y + h / 2]); tags.push(() => tag(x, y, rows, w, h));
      continue;
    }
    const x1 = l.x1 * W, y1 = l.y1 * H, x2 = l.x2 * W, y2 = l.y2 * H, L = Math.hypot(x2 - x1, y2 - y1), ux = (x2 - x1) / L, uy = (y2 - y1) / L, rows: [string, number][] = [[l.text, S * 0.95]], [w, h] = sizeOf(rows);
    if (!(L > (Math.abs(ux) * w + Math.abs(uy) * h) + S * 2)) continue;
    const t = [0.5, 0.35, 0.65, 0.25, 0.75].find((k) => { const x = x1 + (x2 - x1) * k, y = y1 + (y2 - y1) * k; return !hits([x - w / 2, y - h / 2, x + w / 2, y + h / 2]); });
    if (t === undefined) continue;
    const cx = x1 + (x2 - x1) * t, cy = y1 + (y2 - y1) * t;
    taken.push([cx - w / 2, cy - h / 2, cx + w / 2, cy + h / 2]);
    lines.push(() => {
      for (const [lw, col] of [[S * 0.42, "rgba(0,0,0,.45)"], [S * 0.18, "#fff"]] as const) {
        ctx.strokeStyle = col; ctx.lineWidth = lw; ctx.lineCap = ctx.lineJoin = "round"; ctx.beginPath(); ctx.moveTo(x1, y1); ctx.lineTo(x2, y2);
        for (const [x, y, d] of [[x1, y1, 1], [x2, y2, -1]]) { const a = S * 0.75, b = S * 0.42; ctx.moveTo(x + d * ux * a - uy * b, y + d * uy * a + ux * b); ctx.lineTo(x, y); ctx.lineTo(x + d * ux * a + uy * b, y + d * uy * a - ux * b); }
        ctx.stroke();
      }
    });
    tags.push(() => tag(cx, cy, rows, w, h));
  }
  // arrows under every tag, whatever order they were placed in
  for (const f of [...lines, ...tags]) f();
}
