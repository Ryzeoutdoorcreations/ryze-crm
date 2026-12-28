"use client";
/**
 * "View in 3D" for a site drawing (David 2026-12-03): the 2D drawing raised into a yard you can turn around.
 *  - areas lie flat with the same swatches as the drawing (turf, pavers, rock…); pavers and concrete are a little raised
 *  - curbing / paver borders are a low band, seat walls a short block, fences a panel with posts, house walls full height
 *  - a "House" outline becomes a house: walls, windows and a hip roof with eaves
 *  - trees, plants, lights and fire pit / BBQ symbols get simple models; custom shapes are raised from their parts
 *  - the client's 3D pergola and BBQ designs (from their quote) are placed in the pergola area / on the BBQ symbol, and
 *    can be dragged anywhere and turned; where they sit is saved with the drawing (DrawingData.models)
 * Clean model look like the pergola designer, not photo-real. Units are feet: x east, z south (down the drawing), y up.
 */
import { useEffect, useRef, useState } from "react";
import { ArButton } from "@/components/ar-button";
import * as THREE from "three";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";
import { buildPergola, dims as pergolaDims, type Palette } from "@/components/pergola/pergola-3d";
import { build as buildBbq, bounds as bbqBounds, stoneLook } from "@/components/bbq/bbq-3d";
import type { PergolaDesign } from "@/lib/pergola-design";
import type { Accessory, BbqDesign, BbqPalette } from "@/lib/bbq-design";
import { isPuttingFlag, isPuttName, coversOf, cutOut, BLOCK_H_IN, BLOCK_L_IN, blockOf, wallLayers, wallColor, stoneOf, stoneWallH, STONE_COLORS, isCmuWall, capColor, CMU_GRAY, CMU_L_IN, CMU_H_IN, type StoneFace, categoryForProduct, layerCategory, topFirst, categoryOf, paverOf, symbolFt, type DrawingData, type DrawSymbol, type ModelSpot, type ProductDraw, type Shape } from "@/lib/site-drawing";
import { builtInFill, fillFor, type Fill, type SwatchProduct } from "./textures";
import { centroid, makeFrame, pointInPoly, polyArea, type XY } from "./geometry";
import { bbqPieces, boxCenter, modelSpot, pergolaPieces, turnedCenter } from "@/lib/drawing-designs";
import { plantModelOf } from "@/lib/plant-models";
import { plantMesh, puttingFlag } from "./plants-3d";
import { libObjectModel } from "./library-3d";
import { RealisticPanel } from "./realistic";
import { bestAngle, fitCamera, yardLabels, facingYard, type Block, type Spot, type Tag } from "./realistic-shot";
import { designKeyOf, GUIDE_H, GUIDE_W, type RenderLabel, type RenderView } from "@/lib/realistic";
import { doorDef, doorOnWall, nearestWall, type DoorDef } from "@/lib/house-doors";

export type YardProduct = SwatchProduct & { name: string; unit: string; section?: string | null; symbol?: string | null; draw?: ProductDraw | null };
export type YardDesigns = {
  /** `more`: the quote's other pergolas (David 2026-12-05), standing on their footprints on the drawing */
  pergola: { design: PergolaDesign; palette: Palette; quote: number; more?: { design: PergolaDesign; palette: Palette; index: number }[] } | null;
  bbq: { design: BbqDesign; palette: BbqPalette; accessories: Accessory[]; quote: number } | null;
};
type Kind = ModelSpot["kind"];
/** A model in the yard: a whole design not on the drawing yet ("pergola" | "bbq" | "firepit"), or one piece standing on its
 *  footprint on the drawing ("f:<shape id>": each pergola, island and fire pit moves on its own; David 2026-12-05). */
type MKey = string;
const isKind = (k: MKey): k is Kind => k === "pergola" || k === "bbq" || k === "firepit";
/** A piece moved or turned here: where its middle now sits on the drawing (feet) and its turn. `gone` = taken off the drawing. */
export type PieceMove = { id: string; x: number; z: number; rot: number; gone?: boolean };
type Placed = { x: number; z: number; rot: number };

const WALL_H = 9, EAVE = 1.5, PITCH = 5 / 12, YARD_WALL_H = 6;
const STUCCO = "#e4dccd", ROOF = "#7a6e66", GROUND = "#d9ccb0";

// ───────────── small builders ─────────────
const mat = (hex: string, extra: THREE.MeshStandardMaterialParameters = {}) => new THREE.MeshStandardMaterial({ color: new THREE.Color(hex), roughness: 0.85, metalness: 0, ...extra });
function shadowed<T extends THREE.Object3D>(o: T, cast = true): T { o.traverse((c) => { if ((c as THREE.Mesh).isMesh) { c.castShadow = cast; c.receiveShadow = true; } }); return o; }
const v2 = ([x, z]: XY) => new THREE.Vector2(x, -z);

/** A flat shape (with holes) raised `h` feet, its top at y0 + h. Caps use material 0, sides material 1. */
function slab(pts: XY[], holes: XY[][], h: number, y0: number, top: THREE.Material, side: THREE.Material) {
  const sh = new THREE.Shape(pts.map(v2));
  for (const hole of holes) if (hole.length > 2) sh.holes.push(new THREE.Path(hole.map(v2)));
  const m = new THREE.Mesh(new THREE.ExtrudeGeometry(sh, { depth: Math.max(0.01, h), bevelEnabled: false }), [top, side]);
  m.rotation.x = -Math.PI / 2; m.position.y = y0; m.receiveShadow = true; m.castShadow = h > 0.3;
  return m;
}

/** A band of boxes along a path (curbing, walls, fences). Boxes overlap at the corners so joints stay closed. */
function band(pts: XY[], closed: boolean, w: number, h: number, y0: number, material: (len: number) => THREE.Material) {
  const g = new THREE.Group(), n = pts.length, segs = closed ? n : n - 1;
  for (let i = 0; i < segs; i++) {
    const a = pts[i], b = pts[(i + 1) % n], dx = b[0] - a[0], dz = b[1] - a[1], L = Math.hypot(dx, dz);
    if (L < 0.05) continue;
    const ux = dx / L, uz = dz / L, s0 = closed || i > 0 ? w / 2 : 0, s1 = closed || i < segs - 1 ? w / 2 : 0, len = L + s0 + s1, mid = (L + s1 - s0) / 2;
    const m = new THREE.Mesh(new THREE.BoxGeometry(len, h, w), material(len));
    m.position.set(a[0] + ux * mid, y0 + h / 2, a[1] + uz * mid); m.rotation.y = -Math.atan2(dz, dx);
    g.add(m);
  }
  return shadowed(g);
}

/** Moves every corner of a closed outline `d` feet inward (negative: outward), corners kept sharp. */
function offsetPoly(pts: XY[], d: number): XY[] {
  let a2 = 0; for (let i = 0; i < pts.length; i++) { const p = pts[i], q = pts[(i + 1) % pts.length]; a2 += p[0] * q[1] - q[0] * p[1]; }
  const sgn = a2 >= 0 ? 1 : -1, n = pts.length;
  const norm = (p: XY, q: XY): XY => { const L = Math.hypot(q[0] - p[0], q[1] - p[1]) || 1; return [(-(q[1] - p[1]) / L) * sgn, ((q[0] - p[0]) / L) * sgn]; };
  return pts.map((p, i) => {
    const prev = pts[(i - 1 + n) % n], next = pts[(i + 1) % n], n1 = norm(prev, p), n2 = norm(p, next);
    const bx = n1[0] + n2[0], bz = n1[1] + n2[1], dot = 1 + n1[0] * n2[0] + n1[1] * n2[1];
    if (dot < 0.15) return [p[0] + n2[0] * d, p[1] + n2[1] * d] as XY; // nearly doubles back: don't spike
    return [p[0] + (bx / dot) * d, p[1] + (bz / dot) * d] as XY;
  });
}
function segCross(a: XY, b: XY, c: XY, d: XY) {
  const o = (p: XY, q: XY, r: XY) => (q[0] - p[0]) * (r[1] - p[1]) - (q[1] - p[1]) * (r[0] - p[0]);
  return o(a, b, c) * o(a, b, d) < 0 && o(c, d, a) * o(c, d, b) < 0;
}
/** Is the inset outline still the same shape (every side still points the same way, no sides crossing)? */
function insetOk(src: XY[], ins: XY[]) {
  const n = src.length;
  for (let i = 0; i < n; i++) {
    const a = src[i], b = src[(i + 1) % n], c = ins[i], d = ins[(i + 1) % n];
    if ((b[0] - a[0]) * (d[0] - c[0]) + (b[1] - a[1]) * (d[1] - c[1]) <= 0) return false;
  }
  for (let i = 0; i < n; i++) for (let j = i + 2; j < n; j++) {
    if (i === 0 && j === n - 1) continue;
    if (segCross(ins[i], ins[(i + 1) % n], ins[j], ins[(j + 1) % n])) return false;
  }
  return true;
}
function dedupe(pts: XY[]) {
  const out: XY[] = [];
  for (const p of pts) { const q = out[out.length - 1]; if (!q || Math.hypot(p[0] - q[0], p[1] - q[1]) > 0.2) out.push(p); }
  if (out.length > 2 && Math.hypot(out[0][0] - out[out.length - 1][0], out[0][1] - out[out.length - 1][1]) < 0.2) out.pop();
  return out;
}

/** A door drawn on the house (David 2026-12-05). */
type YardDoor = { id: string; at: XY; width: number; def: DoorDef; a: XY; b: XY };
/** Builds one door standing in a wall from a to b, its face `out` (1 or -1: which side of the wall is outside). */
function doorMesh(a: XY, b: XY, nx: number, nz: number, def: DoorDef) {
  const L = Math.hypot(b[0] - a[0], b[1] - a[1]), ux = (b[0] - a[0]) / L, uz = (b[1] - a[1]) / L, yaw = -Math.atan2(uz, ux);
  const out = nx * -uz + nz * ux >= 0 ? 1 : -1; // the box's own front (local +z) is (-uz, ux)
  const g = new THREE.Group(); g.position.set((a[0] + b[0]) / 2, 0, (a[1] + b[1]) / 2); g.rotation.y = yaw;
  const H = def.height, box = (w: number, h: number, d: number, x: number, y: number, z: number, m: THREE.Material) => {
    const o = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m); o.position.set(x, y, z * out); g.add(o); return o;
  };
  const trim = mat("#f6f3ee"), bronze = mat("#34302c", { roughness: 0.5, metalness: 0.4 }), glass = mat("#3f5568", { roughness: 0.1, metalness: 0.35 });
  box(L + 0.5, H + 0.25, 0.1, 0, (H + 0.25) / 2, 0.04, trim); // trim round the opening
  if (def.key === "garage") {
    box(L, H, 0.1, 0, H / 2, 0.09, mat("#ece7de"));
    for (let k = 1; k < 4; k++) box(L - 0.1, 0.06, 0.1, 0, (H / 4) * k, 0.12, mat("#c9c2b5"));
    return g;
  }
  if (def.key === "single") {
    box(L - 0.1, H - 0.05, 0.12, 0, (H - 0.05) / 2, 0.09, mat("#6b4a33", { roughness: 0.7 }));
    const knob = new THREE.Mesh(new THREE.SphereGeometry(0.12, 12, 8), mat("#c8a24a", { metalness: 0.7, roughness: 0.3 })); knob.position.set(L / 2 - 0.45, 3.1, 0.2 * out); g.add(knob);
    return g;
  }
  // glass doors: dark frames, one pane each; sliders' panes sit a little in and out of each other
  const n = def.panels, pw = L / n;
  for (let k = 0; k < n; k++) {
    const x = -L / 2 + pw * (k + 0.5), z = def.key === "french" ? 0.09 : k % 2 ? 0.13 : 0.08, w = def.key === "french" ? pw : pw + (k && k < n ? 0.1 : 0);
    box(w, H - 0.05, 0.08, x, (H - 0.05) / 2, z, bronze);
    box(w - 0.45, H - 0.55, 0.09, x, (H - 0.05) / 2, z + 0.01, glass);
    if (def.key === "french") { const h = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.6, 0.08), mat("#c8a24a", { metalness: 0.7 })); h.position.set(x + (k ? -1 : 1) * (pw / 2 - 0.3), 3.2, (z + 0.08) * out); g.add(h); }
  }
  return g;
}
/** The doors that sit on these walls: [edge index, from, to along the edge] for each, and their meshes. Claimed doors are added to `taken`. */
function doorsOn(pts: XY[], closed: boolean, doors: YardDoor[], taken: Set<string>) {
  const on: { edge: number; s0: number; s1: number; door: YardDoor; ab: [XY, XY] }[] = [];
  for (const d of doors) {
    if (taken.has(d.id)) continue;
    const hit = nearestWall(d.at, [{ pts, closed }], 3), ab = hit && doorOnWall(hit, Math.min(d.width, hit.len - 1));
    if (!hit || !ab) continue;
    taken.add(d.id);
    const w = Math.hypot(ab[1][0] - ab[0][0], ab[1][1] - ab[0][1]), c = Math.hypot((ab[0][0] + ab[1][0]) / 2 - hit.a[0], (ab[0][1] + ab[1][1]) / 2 - hit.a[1]);
    on.push({ edge: hit.edge, s0: c - w / 2, s1: c + w / 2, door: d, ab });
  }
  return on;
}

/** A house from its outline: stucco walls with windows and doors, and a hip roof (sloped all round, eaves past the walls). */
function buildHouse(raw: XY[], doors: YardDoor[] = [], taken = new Set<string>(), stories = 1) {
  const g = new THREE.Group(), pts = dedupe(raw);
  g.name = "house"; // the real yard already has the house: left out of "View in your yard" (src/lib/ar-view.ts)
  if (pts.length < 3) return g;
  const mine = doorsOn(pts, true, doors, taken);
  // a 2 story house (David 2026-12-26): a second floor of walls on top, a trim band between the floors, windows on both
  const H = WALL_H * stories;
  g.add(shadowed(slab(pts, [], H, 0, mat(STUCCO), mat(STUCCO))));
  if (stories > 1) g.add(band(offsetPoly(pts, -0.12), true, 0.25, 0.5, WALL_H - 0.25, () => mat("#f1ece4")));
  // windows: one every ~11 ft on walls 7 ft or longer
  const glass = mat("#4a5c6e", { roughness: 0.2, metalness: 0.3 }), trim = mat("#f6f3ee");
  const inward = offsetPoly(pts, 1);
  for (let i = 0; i < pts.length; i++) {
    const a = pts[i], b = pts[(i + 1) % pts.length], L = Math.hypot(b[0] - a[0], b[1] - a[1]);
    if (L < 7 && !mine.some((d) => d.edge === i)) continue;
    const ux = (b[0] - a[0]) / L, uz = (b[1] - a[1]) / L;
    // outward = away from the inset point's side
    const mx = (a[0] + b[0]) / 2, mz = (a[1] + b[1]) / 2, ix = (inward[i][0] + inward[(i + 1) % pts.length][0]) / 2, iz = (inward[i][1] + inward[(i + 1) % pts.length][1]) / 2;
    let nx = -uz, nz = ux; if ((ix - mx) * nx + (iz - mz) * nz > 0) { nx = -nx; nz = -nz; }
    for (const d of mine) if (d.edge === i) g.add(doorMesh(d.ab[0], d.ab[1], nx, nz, d.door.def));
    const count = L < 7 ? 0 : Math.max(1, Math.floor(L / 11));
    for (let k = 0; k < count; k++) {
      const t = (k + 0.5) / count;
      const px = a[0] + ux * L * t, pz = a[1] + uz * L * t, yaw = -Math.atan2(uz, ux);
      const door = mine.some((d) => d.edge === i && L * t + 2.3 > d.s0 && L * t - 2.3 < d.s1); // no window where a door is (upstairs still gets one)
      for (let f = door ? 1 : 0; f < stories; f++) {
        const y = 4.6 + f * WALL_H;
        const fr = new THREE.Mesh(new THREE.BoxGeometry(3.6, 4.6, 0.12), trim); fr.position.set(px + nx * 0.04, y, pz + nz * 0.04); fr.rotation.y = yaw; g.add(fr);
        const gl = new THREE.Mesh(new THREE.BoxGeometry(3.1, 4.1, 0.12), glass); gl.position.set(px + nx * 0.08, y, pz + nz * 0.08); gl.rotation.y = yaw; g.add(gl);
      }
    }
  }
  g.add(hipRoof(pts, EAVE, H));
  return g;
}

/** A hip roof over an outline: eaves `eaveOut` ft past it, sloping up at the house pitch to an inset ridge; flat cap when it can't close. */
function hipRoof(pts: XY[], eaveOut: number, y0: number) {
  const g = new THREE.Group();
  const eave = offsetPoly(pts, -eaveOut);
  let lo = 0, hi = 0;
  for (const p of eave) for (const q of eave) hi = Math.max(hi, Math.hypot(p[0] - q[0], p[1] - q[1]));
  hi /= 2;
  for (let k = 0; k < 28; k++) { const mid = (lo + hi) / 2; if (insetOk(eave, offsetPoly(eave, mid))) lo = mid; else hi = mid; }
  const inset = lo * 0.995, top = offsetPoly(eave, inset), rise = inset * PITCH;
  const pos: number[] = [];
  const tri = (a: THREE.Vector3, b: THREE.Vector3, c: THREE.Vector3) => pos.push(a.x, a.y, a.z, b.x, b.y, b.z, c.x, c.y, c.z);
  for (let i = 0; i < eave.length; i++) {
    const j = (i + 1) % eave.length;
    const e0 = new THREE.Vector3(eave[i][0], y0, eave[i][1]), e1 = new THREE.Vector3(eave[j][0], y0, eave[j][1]);
    const t0 = new THREE.Vector3(top[i][0], y0 + rise, top[i][1]), t1 = new THREE.Vector3(top[j][0], y0 + rise, top[j][1]);
    tri(e0, e1, t1); tri(e0, t1, t0);
  }
  const roofM = mat(ROOF, { roughness: 0.9, side: THREE.DoubleSide, flatShading: true });
  const geo = new THREE.BufferGeometry(); geo.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3)); geo.computeVertexNormals();
  g.add(shadowed(new THREE.Mesh(geo, roofM)));
  if (polyArea(top) > 0.5) { const cap = slab(top, [], 0.01, y0 + rise - 0.005, roofM, roofM); g.add(cap); }
  // fascia board round the eaves
  g.add(band(eave, true, 0.15, 0.6, y0 - 0.45, () => mat("#f1ece4")));
  return g;
}

/** Covered patio (David 2026-12-06): posts and a roof, no walls. Posts stand at the corners and every ~10 ft, but not along the house. */
function buildPatio(raw: XY[], roof: "flat" | "pitch", houses: XY[][], skip: number[] = [], onPost?: (n: number, post: THREE.Group) => void) {
  const g = new THREE.Group(), pts = dedupe(raw);
  if (pts.length < 3) return g;
  let num = 0;
  const nearHouse = ([x, z]: XY) => houses.some((h) => h.some((a, i) => { const b = h[(i + 1) % h.length]; const dx = b[0] - a[0], dz = b[1] - a[1], L2 = dx * dx + dz * dz || 1, t = Math.max(0, Math.min(1, ((x - a[0]) * dx + (z - a[1]) * dz) / L2)); return Math.hypot(a[0] + dx * t - x, a[1] + dz * t - z) < 1.5; }));
  const inner = offsetPoly(pts, 0.4), postH = roof === "flat" ? WALL_H - 0.6 : WALL_H, postM = mat("#efe9df");
  for (let i = 0; i < inner.length; i++) {
    const a = inner[i], b = inner[(i + 1) % inner.length], L = Math.hypot(b[0] - a[0], b[1] - a[1]), n = Math.max(1, Math.ceil(L / 10));
    for (let k = 0; k < n; k++) {
      const p: XY = [a[0] + ((b[0] - a[0]) * k) / n, a[1] + ((b[1] - a[1]) * k) / n];
      if (nearHouse(p) || nearHouse(pts[i]) && k === 0) continue;
      const no = num++;
      if (skip.includes(no)) continue;
      const post = new THREE.Mesh(new THREE.BoxGeometry(0.5, postH, 0.5), postM); post.position.y = postH / 2;
      const pg = new THREE.Group(); pg.position.set(p[0], 0, p[1]); pg.add(post);
      if (onPost) onPost(no, pg); else g.add(pg);
    }
  }
  if (roof === "pitch") g.add(hipRoof(pts, 1, WALL_H));
  else {
    const out = offsetPoly(pts, -0.75);
    g.add(slab(out, [], 0.6, WALL_H - 0.6, mat("#e9e4da"), mat("#f1ece4")));
  }
  return shadowed(g);
}

function pathLight(x: number, z: number) {
  const g = new THREE.Group(); g.position.set(x, 0, z);
  const post = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.12, 1.8, 10), mat("#3b3530", { roughness: 0.5, metalness: 0.4 })); post.position.y = 0.9; g.add(post);
  const cap = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.2, 0.22, 14), mat("#fff3d6", { emissive: new THREE.Color("#ffcf73"), emissiveIntensity: 1.6 })); cap.position.y = 1.85; g.add(cap);
  return shadowed(g);
}
function feature(x: number, z: number, d: number, rot: number, fire: boolean) {
  const g = new THREE.Group(); g.position.set(x, 0, z); g.rotation.y = (-rot * Math.PI) / 180;
  const st = mat("#d9cbb2"), cap = mat("#5a5550", { roughness: 0.6 });
  if (fire) {
    const h = 1.5;
    g.add(new THREE.Mesh(new THREE.BoxGeometry(d, h, d), st)).position.y = h / 2;
    const top = new THREE.Mesh(new THREE.BoxGeometry(d + 0.2, 0.15, d + 0.2), cap); top.position.y = h + 0.07; g.add(top);
    const pit = new THREE.Mesh(new THREE.BoxGeometry(d * 0.55, 0.05, d * 0.55), mat("#1c1917")); pit.position.y = h + 0.16; g.add(pit);
    const glow = new THREE.Mesh(new THREE.ConeGeometry(d * 0.12, 0.7, 8), mat("#ffb347", { emissive: new THREE.Color("#ff8a1f"), emissiveIntensity: 2 })); glow.position.y = h + 0.5; g.add(glow);
  } else {
    const L = Math.max(4, d), D = 3, h = 3;
    g.add(new THREE.Mesh(new THREE.BoxGeometry(L, h, D), st)).position.y = h / 2;
    const top = new THREE.Mesh(new THREE.BoxGeometry(L + 0.25, 0.15, D + 0.25), cap); top.position.y = h + 0.07; g.add(top);
    const grill = new THREE.Mesh(new THREE.BoxGeometry(2.5, 0.5, 1.8), mat("#b8bcc0", { metalness: 0.7, roughness: 0.3 })); grill.position.set(0, h + 0.4, 0); g.add(grill);
  }
  return shadowed(g);
}

// ───────────── textures ─────────────
/** Easton / Weston block colour until David's swatch photo is in (a warm tan, like "Sierra") */
const BLOCK_SHADE = "#c9b79c";
/** Travertine wall caps: warm ivory */
const TRAVERTINE = "#e4d5bd";
const texCache = new Map<string, THREE.Texture>();
function fillTex(f: Fill, aniso: number) {
  let t = texCache.get(f.key);
  if (!t) {
    t = new THREE.TextureLoader().load(f.url);
    t.wrapS = t.wrapT = THREE.RepeatWrapping; t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = aniso;
    texCache.set(f.key, t);
  }
  return t;
}

/**
 * Putting green surface in 3D (David 2026-12-15): the 2D striped fill read as plain turf from the 3D camera, so the green gets its
 * own brighter, smoother tile with bold mowing stripes (two 3 ft bands per 6 ft tile) and a fine, tight speckle instead of blades.
 */
const GREEN_TILE_FT = 6;
function puttingTex(aniso: number) {
  let t = texCache.get("putting3d");
  if (t) return t;
  const px = 256, c = document.createElement("canvas"); c.width = c.height = px;
  const g = c.getContext("2d")!;
  let seed = 11; const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  g.fillStyle = "#79d14f"; g.fillRect(0, 0, px / 2, px);
  g.fillStyle = "#5fb93a"; g.fillRect(px / 2, 0, px / 2, px);
  for (let i = 0; i < 9000; i++) {
    const light = rnd() < 0.5;
    g.fillStyle = light ? `rgba(200,245,160,${0.18 + rnd() * 0.15})` : `rgba(40,110,25,${0.15 + rnd() * 0.15})`;
    g.fillRect(rnd() * px, rnd() * px, 1, 1);
  }
  t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping; t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = aniso;
  texCache.set("putting3d", t);
  return t;
}

/**
 * Block wall face (David 2026-12-03, Easton / Weston stone): a 1 ft x 1 ft tile of 12" x 4" blocks laid in running bond, 3 layers,
 * each block a little different in shade, with soft tumbled edges and tight dry-stack joints. Swapped for David's photo swatch
 * once it's in (public/walls/…).
 */
function blockTex(hex: string, lenIn: number, hIn: number, aniso: number) {
  const key = `block:${hex}:${lenIn}:${hIn}`;
  let t = texCache.get(key);
  if (t) return t;
  const px = 512, rows = Math.max(1, Math.round(12 / hIn)), cols = Math.max(1, Math.round(12 / lenIn)), rh = px / rows, cw = px / cols;
  const c = document.createElement("canvas"); c.width = c.height = px;
  const g = c.getContext("2d")!, base = new THREE.Color(hex);
  let seed = 7; const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  g.fillStyle = "#4a4239"; g.fillRect(0, 0, px, px);
  for (let r = 0; r < rows; r++) {
    const off = r % 2 ? cw / 2 : 0;
    for (let k = -1; k <= cols; k++) {
      const x = k * cw + off, y = r * rh, j = 2.5;
      const col = base.clone().offsetHSL((rnd() - 0.5) * 0.02, (rnd() - 0.5) * 0.06, (rnd() - 0.5) * 0.09);
      const grad = g.createLinearGradient(0, y, 0, y + rh);
      grad.addColorStop(0, `#${col.clone().offsetHSL(0, 0, 0.05).getHexString()}`); grad.addColorStop(0.5, `#${col.getHexString()}`); grad.addColorStop(1, `#${col.clone().offsetHSL(0, 0, -0.07).getHexString()}`);
      g.fillStyle = grad;
      g.beginPath(); (g as CanvasRenderingContext2D & { roundRect: (x: number, y: number, w: number, h: number, r: number) => void }).roundRect(x + j, y + j, cw - 2 * j, rh - 2 * j, 9); g.fill();
      // stone grain: specks and pits
      for (let i = 0; i < 260; i++) {
        const sx = x + j + rnd() * (cw - 2 * j), sy = y + j + rnd() * (rh - 2 * j), d = rnd();
        g.fillStyle = d < 0.5 ? `rgba(0,0,0,${0.05 + rnd() * 0.08})` : `rgba(255,255,255,${0.04 + rnd() * 0.07})`;
        g.fillRect(sx, sy, 1 + rnd() * 3, 1 + rnd() * 2);
      }
    }
  }
  t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping; t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = aniso;
  texCache.set(key, t);
  return t;
}
/** A block wall's materials for one straight piece (BoxGeometry faces: ends, top, bottom, two faces), textures scaled to feet */
/** Stacked stone veneer on one or both faces of a wall drawn along `pts` (David 2026-12-15): "front" is the left side walking the wall as drawn */
function stoneFacing(pts: XY[], wallW: number, h: number, face: StoneFace, hex: string, img?: string) {
  const g = new THREE.Group(), T = 0.12, plain = mat(hex, { roughness: 0.95 });
  for (let i = 0; i < pts.length - 1; i++) {
    const a = pts[i], b = pts[i + 1], dx = b[0] - a[0], dz = b[1] - a[1], L = Math.hypot(dx, dz);
    if (L < 0.05) continue;
    const nx = dz / L, nz = -dx / L, len = L + (i > 0 ? wallW / 2 : 0) + (i < pts.length - 2 ? wallW / 2 : 0), mid = (L + (i < pts.length - 2 ? wallW / 2 : 0) - (i > 0 ? wallW / 2 : 0)) / 2;
    for (const sg of face === "both" ? [1, -1] : face === "front" ? [1] : [-1]) {
      const look = stoneLook(hex, img, len / 2, (h + 0.02) / 2);
      const m = new THREE.Mesh(new THREE.BoxGeometry(len, h + 0.02, T), [plain, plain, plain, plain, look, look]);
      const off = sg * (wallW / 2 + T / 2);
      m.position.set(a[0] + (dx / L) * mid + nx * off, (h + 0.02) / 2, a[1] + (dz / L) * mid + nz * off); m.rotation.y = -Math.atan2(dz, dx);
      g.add(m);
    }
  }
  return shadowed(g);
}
function blockWallMats(hex: string, lenIn: number, hIn: number, aniso: number, len: number, h: number, w: number, photo?: string) {
  // David's photo tiles are 3 ft x 2 ft of 12" x 4" blocks (3 blocks x 6 layers); other block sizes use the drawn blocks
  const usePhoto = photo && lenIn === 12 && hIn === 4;
  const face = (u: number) => {
    const t = (usePhoto ? fillTex({ key: `wall:${photo}`, url: photo, ft: 3 }, aniso) : blockTex(hex, lenIn, hIn, aniso)).clone();
    if (usePhoto) t.repeat.set(u / 3, h / 2); else t.repeat.set(u, h);
    t.needsUpdate = true; return mat("#ffffff", { map: t, roughness: 0.95 });
  };
  // the top shows the same blocks seen from above: one layer of the tile stretched across the 8" depth, a joint every block
  const top = (() => {
    const t = (usePhoto ? fillTex({ key: `wall:${photo}`, url: photo, ft: 3 }, aniso) : blockTex(hex, lenIn, hIn, aniso)).clone();
    if (usePhoto) t.repeat.set(len / 3, 1 / 6); else t.repeat.set(len, hIn / 12);
    t.needsUpdate = true; return mat("#ffffff", { map: t, roughness: 0.95 });
  })();
  return [face(w), face(w), top, top, face(len), face(len)];
}

/** What kind of thing a shape is, looking past "Other" to the product on it (an "Other area" with a turf item is turf). */
function kindOf(s: Shape, products: Map<string, YardProduct>) {
  if (!/_other$/.test(s.category) || !s.items[0]) return s.category;
  const catOf = (id: string) => { const p = products.get(id); return p ? categoryForProduct({ name: p.name, unit: p.unit, section: p.section ?? null, draw: p.draw ?? null } as Parameters<typeof categoryForProduct>[0]) : null; };
  // pavers filled over ground prep show as pavers (David 2026-12-11)
  const layer = (id: string) => { const p = products.get(id); return p ? layerCategory({ name: p.name, unit: p.unit, section: p.section ?? null, draw: p.draw ?? null } as Parameters<typeof layerCategory>[0]) : null; };
  return catOf(topFirst(s.items, layer)[0].productId) ?? s.category;
}
const nameOf = (s: Shape, products: Map<string, YardProduct>) => `${s.label} ${s.items.map((i) => products.get(i.productId)?.name ?? "").join(" ")}`.toLowerCase();
const BBQ_WORDS = /bbq|kitchen|island|grill/;

/** The symbol the BBQ design stands on: one named BBQ / kitchen / island / grill, else a feature that isn't a fire pit. */
const bbqSpot = (shapes: Shape[], products: Map<string, YardProduct>) => shapes.find((s) => s.kind === "count" && s.points.length && BBQ_WORDS.test(nameOf(s, products)))
  ?? shapes.find((s) => s.kind === "count" && s.points.length && s.category === "feature" && !/fire/.test(nameOf(s, products)));

/** Where a model sits by default: in the biggest pergola area (lined up with it), or on a BBQ symbol. */
function autoSpot(kind: Kind, shapes: Shape[], ft: Map<string, XY[]>, products: Map<string, YardProduct>, designs: YardDesigns, house: XY[] | null): Placed | null {
  // footprints placed by the builders inside the drawing (David 2026-12-05): the design stands right on them, turned the same way
  const tagged = shapes.filter((s) => s.design === kind && !s.designIdx && (ft.get(s.id)?.length ?? 0) > 2);
  // measured along the footprints' own turn, so the model lands exactly on what the 2D drawing shows (David 2026-12-05)
  if (tagged.length) {
    const pieces = kind === "pergola" ? (designs.pergola?.design ? pergolaPieces(designs.pergola.design) : []) : designs.bbq ? bbqPieces(designs.bbq.design) : [];
    const spot = modelSpot(kind, pieces, (kind === "pergola" ? tagged.slice(0, 1) : tagged).map((s) => ft.get(s.id)!), tagged[0].rot ?? 0);
    if (spot) return spot;
    const c = centroid(ft.get(tagged[0].id)!);
    return { x: c[0], z: c[1], rot: tagged[0].rot ?? 0 };
  }
  if (kind === "pergola") {
    const areas = shapes.filter((s) => s.kind === "area" && kindOf(s, products) === "pergola" && (ft.get(s.id)?.length ?? 0) > 2);
    const best = areas.sort((a, b) => polyArea(ft.get(b.id)!) - polyArea(ft.get(a.id)!))[0];
    if (!best) return null;
    const pts = ft.get(best.id)!, c = centroid(pts);
    // smallest rectangle round the area: its long side's direction
    let bestR: { a: number; w: number; l: number; area: number } | null = null;
    for (let i = 0; i < pts.length; i++) {
      const p = pts[i], q = pts[(i + 1) % pts.length], a = Math.atan2(q[1] - p[1], q[0] - p[0]), ca = Math.cos(-a), sa = Math.sin(-a);
      const rx = pts.map(([x, z]) => x * ca - z * sa), rz = pts.map(([x, z]) => x * sa + z * ca);
      const w = Math.max(...rx) - Math.min(...rx), l = Math.max(...rz) - Math.min(...rz);
      if (!bestR || w * l < bestR.area) bestR = { a, w, l, area: w * l };
    }
    let a = bestR!.a;
    const d = designs.pergola?.design, { W, D } = d ? pergolaDims(d) : { W: bestR!.w, D: bestR!.l };
    if (Math.abs(bestR!.w - D) + Math.abs(bestR!.l - W) < Math.abs(bestR!.w - W) + Math.abs(bestR!.l - D)) a += Math.PI / 2;
    // the front (+Z of the pergola) faces away from the house, or down the drawing when there's no house
    const fx = -Math.sin(a), fz = Math.cos(a), away = house ? (() => { const h = centroid(house); return [c[0] - h[0], c[1] - h[1]]; })() : [0, 1];
    if (fx * away[0] + fz * away[1] < 0) a += Math.PI;
    return { x: c[0], z: c[1], rot: ((a * 180) / Math.PI + 360) % 360 };
  }
  const spot = bbqSpot(shapes, products);
  if (!spot) return null;
  const p = ft.get(spot.id)![0];
  return { x: p[0], z: p[1], rot: spot.rot ?? 0 };
}

type ViewName = "corner" | "top" | "eye";
/** A plain picture of the yard for the realistic one to be painted from, and where its measurements go (top view only). */
export type YardShot = { view: RenderView; image: string; labels: RenderLabel[] };

export function Yard3DView({ data, products, symbols, designs, canEdit, onModels, onPiece, onClose, stoneColors = STONE_COLORS, backLabel = "Drawing", drawing }: {
  data: DrawingData; products: Map<string, YardProduct>; symbols: Map<string, DrawSymbol>; designs: YardDesigns; canEdit: boolean;
  /** Stacked stone colours for stone-faced walls (Settings › BBQ island designer) */
  stoneColors?: { name: string; hex: string; img?: string }[];
  onModels: (m: ModelSpot[]) => void; onPiece?: (m: PieceMove) => void; onClose: () => void;
  /** The close button's words (the customer portal says "My Design") */
  backLabel?: string;
  /** Set for the team: "Realistic" makes photo-like pictures of this drawing (David 2026-12-26) */
  drawing?: { id: string; name: string };
}) {
  const host = useRef<HTMLDivElement>(null);
  const api = useRef<{ view: (v: ViewName) => void; turn: (deg: number) => void; reset: () => void; remove: () => void; restore: (k: Kind) => void; picture: () => string | null; yard: () => THREE.Object3D; shots: (mine: boolean) => YardShot[] } | null>(null);
  const [removed, setRemoved] = useState<Kind[]>([]);
  const [selected, setSelected] = useState<MKey | null>(null);
  const [pieceLabel, setPieceLabel] = useState<Record<MKey, string>>({});
  const [hasPlants, setHasPlants] = useState(false);
  const [failed, setFailed] = useState(false);
  const [notes, setNotes] = useState<string[]>([]);
  const [realistic, setRealistic] = useState(false);
  const latest = useRef({ onModels, onPiece, selected }); latest.current = { onModels, onPiece, selected };

  useEffect(() => {
    const el = host.current; if (!el) return;
    let renderer: THREE.WebGLRenderer;
    try { renderer = new THREE.WebGLRenderer({ antialias: true }); } catch { setFailed(true); return; }
    const small = Math.min(window.innerWidth, window.innerHeight) < 700;
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, small ? 2 : 1.75));
    renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFShadowMap;
    renderer.outputColorSpace = THREE.SRGBColorSpace; renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.toneMappingExposure = 1.05;
    const cv = renderer.domElement;
    cv.style.display = "block"; cv.style.width = "100%"; cv.style.height = "100%"; cv.style.touchAction = "none";
    el.appendChild(cv);
    const aniso = Math.min(8, renderer.capabilities.getMaxAnisotropy());

    // ── shapes in feet, centred on the drawing so the camera and shadows sit round it ──
    const fr = makeFrame(data.origin ?? data.center);
    const shapes = data.shapes.filter((s) => s.points.length);
    const raw = new Map(shapes.map((s) => [s.id, s.points.map(fr.toFt)]));
    const all = [...raw.values()].flat();
    const bx = all.length ? [Math.min(...all.map((p) => p[0])), Math.max(...all.map((p) => p[0])), Math.min(...all.map((p) => p[1])), Math.max(...all.map((p) => p[1]))] : [-20, 20, -20, 20];
    const cx = (bx[0] + bx[1]) / 2, cz = (bx[2] + bx[3]) / 2;
    const ft = new Map([...raw].map(([id, pts]) => [id, pts.map(([x, z]) => [x - cx, z - cz] as XY)]));
    const ext = Math.max(30, bx[1] - bx[0], bx[3] - bx[2]);

    const scene = new THREE.Scene();
    scene.background = new THREE.Color("#dfe9f3");
    scene.fog = new THREE.Fog("#dfe9f3", ext * 2.5, ext * 6);
    scene.add(new THREE.HemisphereLight("#ffffff", "#b9a98f", 1.05));
    const sun = new THREE.DirectionalLight("#fff4e0", 2.1);
    sun.position.set(ext * 0.5, ext * 0.9, ext * 0.4); sun.castShadow = true;
    sun.shadow.mapSize.set(small ? 1024 : 2048, small ? 1024 : 2048);
    const sc = ext * 0.8 + 10; Object.assign(sun.shadow.camera, { left: -sc, right: sc, top: sc, bottom: -sc, near: 1, far: ext * 4 });
    sun.shadow.bias = -0.0005; sun.shadow.normalBias = 0.03;
    scene.add(sun);
    const ground = new THREE.Mesh(new THREE.CircleGeometry(ext * 5, 48), mat(GROUND, { roughness: 1 }));
    ground.rotation.x = -Math.PI / 2; ground.position.y = -0.01; ground.receiveShadow = true; scene.add(ground);

    const yard = new THREE.Group(); scene.add(yard);
    const order = [...shapes].sort((a, b) => (a.z ?? 0) - (b.z ?? 0));
    const sideM = mat("#9a9184");
    const houses: XY[][] = [], patios: { id: string; pts: XY[]; roof: "flat" | "pitch"; skip: number[] }[] = [];
    // doors on the house (David 2026-12-05): each house / wall line takes the doors drawn on it
    const doors: YardDoor[] = shapes.filter((s) => s.category === "door" && s.points.length >= 2).map((s) => {
      const [a, b] = ft.get(s.id)!;
      return { id: s.id, a, b, at: [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2] as XY, width: Math.hypot(b[0] - a[0], b[1] - a[1]), def: doorDef(s.doorType) };
    });
    const doorsTaken = new Set<string>();
    let layer = 0;
    const lift = () => 0.004 * ++layer;
    const brickTex = (len: number, w: number, key = "pavers") => {
      const f = builtInFill(key); if (!f) return mat("#b79d80");
      const t = fillTex(f, aniso).clone(); t.repeat.set(len / f.ft, w / (f.h ?? f.ft)); return mat("#ffffff", { map: t });
    };
    // paver borders take the shape's paver colour (its own fill, or the line's colour)
    const curbM = (s: Shape) => (len: number) => s.dash === "brick" || /paver|brick/.test(nameOf(s, products)) ? brickTex(len, 0.5, paverOf(s)?.key ?? "pavers") : mat(s.color ?? "#cbc3b5");
    // raised areas (David 2026-12-14): pavers filled inside a block wall and built up, so the top sits on the wall
    const raisedFt = (s: Shape | null) => (s && s.kind === "area" && (s.raise ?? 0) > 0 ? s.raise! / 12 : 0);
    const raisedAreas = shapes.filter((s) => raisedFt(s) > 0 && ft.get(s.id)!.length >= 3).map((s) => ({ pts: ft.get(s.id)!, h: raisedFt(s) + 0.03 }));
    /** How high the ground is at a spot: the top of the highest raised area it's in, else 0. Plants, lights and models stand on it. */
    const groundAt = (x: number, z: number) => raisedAreas.reduce((m, r) => (r.h > m && pointInPoly([x, z], r.pts) ? r.h : m), 0);
    const areaMesh = (pts: XY[], holes: XY[][], k: string, s: Shape | null, fill: Fill | null, color: string): THREE.Object3D => {
      const up = raisedFt(s);
      // a putting green however it was set up: its type, its fill, or a turf area whose own name / first item says putting
      if (!up && (k === "putting_green" || fill?.key === "putting_green" || (s && /turf/.test(k) && isPuttName(`${s.label} ${products.get(s.items[0]?.productId ?? "")?.name ?? ""}`)))) return greenMesh(pts, holes, s);
      // raised: the top sits just above the wall's top, so it reads flush with the wall in 3D
      const h = up ? up + 0.03 : /pavers|concrete/.test(k) ? 0.15 : /turf|putting/.test(k) ? 0.07 : k === "planter" ? 0.05 : 0.03;
      let top: THREE.Material;
      if (fill) { const t = fillTex(fill, aniso); const tt = t.clone(); tt.repeat.set(1 / fill.ft, 1 / (fill.h ?? fill.ft)); top = mat("#ffffff", { map: tt, roughness: k === "turf" ? 1 : 0.9 }); }
      else top = mat(color);
      const m = slab(pts, holes, h, lift(), top, up ? mat("#b9ad9b") : s && /pavers|concrete/.test(k) ? mat("#b5aa98") : sideM);
      return m;
    };
    /**
     * A putting green (David 2026-12-15) so it stands out from the turf around it: a brighter, smoother striped surface sitting a little
     * above the turf, framed by a slightly taller fringe (collar) of turf just outside every edge, holes included. The fringe is the
     * turf the rep picked for it (its width and look), else a darker 1 ft band of plain turf.
     */
    const greenMesh = (pts: XY[], holes: XY[][], s: Shape | null) => {
      const g = new THREE.Group();
      const tt = puttingTex(aniso).clone(); tt.repeat.set(1 / GREEN_TILE_FT, 1 / GREEN_TILE_FT);
      const top = mat("#ffffff", { map: tt, roughness: 0.55 });
      g.add(slab(pts, holes, 0.11, lift(), top, mat("#4f9a30")));
      const fi = s?.items.find((x) => x.fringe), w = fi && fi.factor > 0 ? Math.min(10, fi.factor) : 1;
      const picked = fi ? fillFor({ kind: "area", category: "turf", items: [{ productId: fi.productId, basis: "measure", factor: 1 }] } as unknown as Shape, products) : null;
      const turf = picked ?? builtInFill("turf");
      const fringeM = (len: number) => {
        if (!turf) return mat("#3d6e22", { roughness: 1 });
        const t = fillTex(turf, aniso).clone(); t.repeat.set(len / turf.ft, w / (turf.h ?? turf.ft));
        return mat(picked ? "#e2ecd8" : "#b4d494", { map: t, roughness: 1 });
      };
      const y0 = lift();
      // just outside the green: the outline pushed out half the width, each hole pulled in half the width
      for (const [ring, d] of [[pts, -w / 2] as const, ...holes.map((h) => [h, w / 2] as const)]) if (ring.length > 2) g.add(band(offsetPoly(ring, d), true, w, 0.14, y0, fringeM));
      return g;
    };
    /** An area's surface in pieces [outer, ...holes]: cutouts set to subtract from it and the shapes drawn inside / on top of it taken out. */
    const netOf = (s: Shape, pts: XY[]): XY[][][] => {
      const hs = [...shapes.filter((c) => c.subtractFrom === s.id && c.kind === "area"), ...(s.override == null ? coversOf(s, shapes) : [])]
        .map((c) => ft.get(c.id)).filter((h): h is XY[] => !!h && h.length >= 3);
      if (!hs.length) return [[pts]];
      const net = cutOut(pts as [number, number][], hs as [number, number][][]);
      return net ? net.map((poly) => poly.map((r) => (r.length > 1 && r[0][0] === r[r.length - 1][0] && r[0][1] === r[r.length - 1][1] ? r.slice(0, -1) : r) as XY[])) : [[pts, ...hs]];
    };

    // the BBQ design stands in for its symbol, unless it was moved somewhere else by hand
    // the BBQ symbol: hidden while the BBQ design stands on it (kept so it can come back when the design is taken out)
    const symId = designs.bbq ? bbqSpot(shapes, products)?.id : undefined;
    const plantPieces: { key: MKey; inner: THREE.Group; x: number; z: number; name: string }[] = [];
    let symFrom = -1, symObjs: THREE.Object3D[] = [];
    for (const s of order) {
      if (symFrom >= 0) { symObjs = yard.children.slice(symFrom); symFrom = -1; }
      if (s.id === symId) symFrom = yard.children.length;
      const pts = ft.get(s.id)!, k = kindOf(s, products), name = nameOf(s, products);
      if (s.kind === "text" || k === "dimension" || k === "demo" || k === "drip" || k === "pergola" || k === "kitchen3d") continue;
      if (s.kind === "area") {
        if (pts.length < 3) continue;
        if (k === "house") { houses.push(pts); yard.add(buildHouse(pts, doors, doorsTaken, s.stories === 2 ? 2 : 1)); continue; }
        if (k === "patio") { patios.push({ id: s.id, pts, roof: s.roof === "pitch" ? "pitch" : "flat", skip: s.noPosts ?? [] }); continue; }
        if (k === "cutout") { // a pool or anything that's already there
          // sits above every flat surface, so it shows whatever it was drawn on top of
          const water = slab(pts, [], 0.02, 0.17 + lift(), mat("#3fa7d6", { roughness: 0.15, metalness: 0.1 }), mat("#3fa7d6")); yard.add(water);
          yard.add(band(pts, true, 1, 0.3, 0, () => mat("#ece6da"))); continue;
        }
        const lineOnly = k === "area_other" && s.items.length > 0 && s.items.every((i) => products.get(i.productId)?.unit === "LINFT");
        if (lineOnly) { yard.add(band(pts, true, 0.5, 0.25, 0, curbM(s))); continue; }
        // an outline given a fill colour or texture (Fill tool) shows as that surface
        if ((k === "outline" || k === "reference") && s.fill) {
          const fk = s.fill.startsWith("p:") ? s.fill.slice(2).replace(/^pavers.*/, "pavers") : "area_other";
          for (const [o, ...hs] of netOf(s, pts)) yard.add(areaMesh(o, hs, fk, s, fillFor(s, products), "#cbd5e1"));
          continue;
        }
        if (k === "outline" || k === "reference") {
          const line = new THREE.LineLoop(new THREE.BufferGeometry().setFromPoints(pts.map(([x, z]) => new THREE.Vector3(x, 0.02 + lift(), z))), new THREE.LineBasicMaterial({ color: k === "reference" ? "#8b7d66" : "#475569" }));
          yard.add(line); continue;
        }
        for (const [o, ...hs] of netOf(s, pts)) yard.add(areaMesh(o, hs, k, s, fillFor(s, products), categoryOf(k).color));
        if (s.dash === "brick") yard.add(band(pts, true, 0.5, 0.22, raisedFt(s), curbM(s)));
        continue;
      }
      if (s.kind === "line") {
        if (pts.length < 2) continue;
        if (k === "door") continue; // built into the house or wall it's on
        if (k === "structure") {
          // a wall drawn with the Wall tool is a 6 ft yard wall (David 2026-12-06); one with a door on it, or marked as the house, is a house wall (9 ft)
          const on = doorsOn(pts, false, doors, doorsTaken);
          const isHouse = on.length > 0 || !!s.houseWall;
          const wall = band(pts, false, 0.5, isHouse ? WALL_H : YARD_WALL_H, 0, () => mat(STUCCO));
          if (isHouse) wall.name = "house"; // a house wall: already there, so not in "View in your yard"
          yard.add(wall);
          // a door on a hand-drawn wall shows on both faces
          for (const d of on) {
            const [a, b] = d.ab, L = Math.hypot(b[0] - a[0], b[1] - a[1]), nx = -(b[1] - a[1]) / L, nz = (b[0] - a[0]) / L;
            for (const sg of [1, -1]) { const m = doorMesh(a, b, nx * sg, nz * sg, d.door.def); m.position.x += nx * sg * 0.25; m.position.z += nz * sg * 0.25; m.name = "house"; yard.add(m); }
          }
        }
        else if (k === "wall") {
          // block walls (Easton / Weston): 8" deep, real 12" x 4" layers, no cap (David 2026-12-03)
          const bp = s.items.map((it) => products.get(it.productId)).find((p) => p && blockOf({ name: p.name, unit: p.unit, draw: p.draw ?? null }));
          const spec = bp ? blockOf({ name: bp.name, unit: bp.unit, draw: bp.draw ?? null }) : null;
          // masonry (CMU) walls that take stacked stone stand at their picked height (David 2026-12-15)
          const sp = s.items.map((it) => products.get(it.productId)).find((p) => p && stoneOf({ name: p.name, unit: p.unit, draw: p.draw ?? null }));
          const wc = wallColor(s.wallColor), lenIn = spec?.len ?? BLOCK_L_IN, hIn = spec?.h ?? BLOCK_H_IN;
          const wh = sp && !spec ? stoneWallH(s, { name: sp.name, unit: sp.unit, draw: sp.draw ?? null }) / 12 : wallLayers(s.wallH ?? (spec ? null : 19), hIn) * hIn / 12;
          // CMU (8x8x16 concrete block) walls are plain gray block, not the Belgard colours (David 2026-12-15)
          const cmu = isCmuWall(sp ?? bp ? { name: (sp ?? bp)!.name, unit: (sp ?? bp)!.unit } : null);
          const g = band(pts, false, 0.67, wh, 0, () => mat("#fff"));
          g.children.forEach((m) => { const box = (m as THREE.Mesh).geometry as THREE.BoxGeometry; const { width, height, depth } = box.parameters; (m as THREE.Mesh).material = cmu ? blockWallMats(CMU_GRAY, CMU_L_IN, CMU_H_IN, aniso, width, height, depth) : blockWallMats(spec ? wc.hex : BLOCK_SHADE, lenIn, hIn, aniso, width, height, depth, spec ? wc.photo : undefined); });
          yard.add(g);
          if (s.stone && sp) {
            const pick = stoneColors.find((c) => c.name === s.stone!.color) ?? stoneColors[0] ?? STONE_COLORS[0];
            yard.add(stoneFacing(pts, 0.67, wh, s.stone.face, pick.hex, pick.img));
          }
          // travertine cap (David 2026-12-15): 12" wide and about 1" thick on top of the wall
          if (s.cap && sp) {
            const tc = capColor(s.capColor);
            const cap = band(pts, false, 1, 0.1, wh, () => mat(TRAVERTINE, { roughness: 0.85 }));
            cap.children.forEach((m) => {
              const { width } = ((m as THREE.Mesh).geometry as THREE.BoxGeometry).parameters, t = fillTex({ key: `trav:${tc.photo}`, url: tc.photo ?? "", ft: 2 }, aniso).clone();
              t.repeat.set(width / 2, 0.5); t.needsUpdate = true;
              (m as THREE.Mesh).material = mat("#ffffff", { map: t, roughness: 0.8 });
            });
            yard.add(cap);
          }
        }
        else if (k === "fence") {
          const col = s.color ?? (/iron|metal|steel|alum/.test(name) ? "#262626" : "#8a6a4a");
          yard.add(band(pts, false, 0.12, 5.6, 0.2, () => mat(col)));
          for (let i = 0; i < pts.length - 1; i++) {
            const a = pts[i], b = pts[i + 1], L = Math.hypot(b[0] - a[0], b[1] - a[1]), n = Math.max(1, Math.ceil(L / 8));
            for (let j = 0; j <= n; j++) { if (j === 0 && i > 0) continue; const t = j / n, p = new THREE.Mesh(new THREE.BoxGeometry(0.35, 6, 0.35), mat(col)); p.position.set(a[0] + (b[0] - a[0]) * t, 3, a[1] + (b[1] - a[1]) * t); yard.add(shadowed(p)); }
          }
        } else if (k === "curbing" || s.dash === "brick" || (k === "line_other" && s.items.length)) yard.add(band(pts, false, 0.5, 0.25, 0, curbM(s)));
        else if (k === "line_outline" || k === "reference_line") {
          yard.add(new THREE.Line(new THREE.BufferGeometry().setFromPoints(pts.map(([x, z]) => new THREE.Vector3(x, 0.03, z))), new THREE.LineBasicMaterial({ color: "#475569" })));
        }
        continue;
      }
      if (s.kind === "count") {
        const symId = s.sym ?? (s.items[0] ? products.get(s.items[0].productId)?.symbol : null), sym = symId ? symbols.get(symId) : undefined;
        const d = symbolFt(s);
        // on a raised area: whatever a point adds stands on top of it (plants are lifted when they're placed)
        let lifted = () => {};
        for (const [pi, [x, z]] of pts.entries()) {
          lifted();
          const from = yard.children.length, gy = groundAt(x, z);
          lifted = () => { if (gy) for (const o of yard.children.slice(from)) o.position.y += gy; lifted = () => {}; };
          if (sym) {
            const g = new THREE.Group(); g.position.set(x, 0, z); g.rotation.y = (-(s.rot ?? 0) * Math.PI) / 180;
            // a Shapes library object (patio set, car, hot tub…) has its own model (David 2026-12-10); other shapes are raised from their parts
            const model = symId ? libObjectModel(symId) : null;
            if (model) { g.add(model); yard.add(g); continue; }
            for (const part of sym.parts) {
              if (part.pts.length < 2 || part.kind === "text" || part.kind === "count") continue;
              if (part.kind === "area" && part.pts.length > 2) {
                const flat = /turf|putting|pavers|concrete|gravel|planter/.test(part.category);
                if (flat) g.add(areaMesh(part.pts as XY[], [], part.category, null, builtInFill(part.category), categoryOf(part.category).color));
                else g.add(shadowed(slab(part.pts as XY[], [], 3, 0, mat("#5a5550"), mat(part.color ?? (part.category === "cutout" ? "#3fa7d6" : "#d9cbb2")))));
              } else if (part.kind === "line") g.add(band(part.pts as XY[], false, 0.5, part.category === "structure" ? WALL_H : 0.6, 0, () => mat(part.color ?? "#cbc3b5")));
            }
            yard.add(g);
          } else if (isPuttingFlag(name) || k === "tree") {
            // the look picked on this plant, else on its price book item, else guessed from the name and size (David 2026-12-06).
            // Each plant (and cup & flag) can be dragged around the yard; the spot goes back to the drawing (David 2026-12-06).
            const inner = isPuttingFlag(name) ? puttingFlag() : plantMesh(plantModelOf(s, s.items[0] ? products.get(s.items[0].productId) : null, name, d), d, Math.round(x * 7 + z * 13) & 255, name);
            if (isPuttingFlag(name)) inner.rotation.y = -0.6;
            const pid = s.items[0] ? products.get(s.items[0].productId)?.name : null;
            plantPieces.push({ key: `p:${s.id}:${pi}`, inner, x, z, name: (pid || s.label || "Plant").trim() });
          }
          else if (k === "light") yard.add(pathLight(x, z));
          else if (k === "feature") yard.add(feature(x, z, d, s.rot ?? 0, /fire/.test(name)));
          else { const b = new THREE.Mesh(new THREE.BoxGeometry(d * 0.6, d * 0.6, d * 0.6), mat(categoryOf(k).color)); b.position.set(x, d * 0.3, z); yard.add(shadowed(b)); }
        }
        lifted();
      }
    }

    if (symFrom >= 0) symObjs = yard.children.slice(symFrom);
    // covered patios last, so their posts skip the house walls whatever order they were drawn in
    // each post can be tapped and deleted (David 2026-12-06): it joins the movable pieces as "q:<patio id>:<post number>"
    const postPieces: { key: MKey; g: THREE.Group }[] = [];
    for (const pt of patios) yard.add(buildPatio(pt.pts, pt.roof, houses, pt.skip, (n, pg) => postPieces.push({ key: `q:${pt.id}:${n}`, g: pg })));

    // ── the client's pergola and BBQ designs: added by the rep, placed and movable ──
    const models = new Map<MKey, THREE.Group>();
    const spots = new Map<MKey, Placed>();
    const toWorld = (m: ModelSpot): Placed => { const [x, z] = fr.toFt(m.at); return { x: x - cx, z: z - cz, rot: m.rot }; };
    /** An invisible box round a model so a tap anywhere on it picks it (a lattice top is mostly gaps). Call before it's placed. */
    const hitM = new THREE.MeshBasicMaterial({ visible: false });
    const addHitBox = (g: THREE.Group) => {
      const b = new THREE.Box3().setFromObject(g); if (b.isEmpty()) return;
      const sz = b.getSize(new THREE.Vector3()), c = b.getCenter(new THREE.Vector3());
      const m = new THREE.Mesh(new THREE.BoxGeometry(sz.x, sz.y, sz.z), hitM); m.position.copy(c); g.add(m);
    };
    const place = (k: MKey, p: Placed) => { const g = models.get(k); if (!g) return; g.position.set(p.x, groundAt(p.x, p.z), p.z); g.rotation.y = (-p.rot * Math.PI) / 180; spots.set(k, p); };
    // fire pits split off a BBQ design go wherever the BBQ goes until they're moved
    const autoFor = (k: Kind) => autoSpot(k === "firepit" && models.has("bbq") && !shapes.some((s) => s.design === "firepit") ? "bbq" : k, shapes, ft, products, designs, houses[0] ?? null);
    const fallback = (k: Kind): Placed => k === "firepit" && spots.has("bbq") ? spots.get("bbq")! : k === "pergola" ? { x: -ext * 0.15, z: ext * 0.15, rot: 0 } : { x: ext * 0.15, z: ext * 0.2, rot: 0 };
    const missing: string[] = [];
    // ── designs on the drawing: every footprint is its own piece, standing exactly on it and moved on its own ──
    const feet = (tag: Kind) => shapes.filter((s) => s.design === tag && (ft.get(s.id)?.length ?? 0) > 2);
    const pieceName = new Map<MKey, string>(), pieceStart = new Map<MKey, Placed>();
    const addPiece = (s: Shape, inner: THREE.Object3D, mid: XY, name: string) => {
      const key = `f:${s.id}`, rot = s.rot ?? 0, [x, z] = turnedCenter([ft.get(s.id)!], rot);
      inner.position.x -= mid[0]; inner.position.z -= mid[1];
      const g = new THREE.Group(); g.add(inner); addHitBox(g); g.userData.model = key; models.set(key, g); yard.add(g);
      pieceName.set(key, name); pieceStart.set(key, { x, z, rot }); place(key, { x, z, rot });
    };
    const pergolaFeet = feet("pergola");
    for (const s of pergolaFeet) {
      const one = s.designIdx ? designs.pergola?.more?.find((m) => m.index === s.designIdx) : designs.pergola;
      if (!one?.design.width || !one.design.depth) continue;
      addPiece(s, shadowed(buildPergola(one.design, one.palette)), [0, 0], pergolaFeet.length > 1 ? `Pergola ${(s.designIdx ?? 0) + 1}` : "Pergola");
    }
    const bbqFeet = feet("bbq"), pitFeet = feet("firepit");
    if (designs.bbq && (bbqFeet.length || pitFeet.length)) {
      // one build of the whole design, split into its islands and fire pits (each sits where the builder has it)
      const d = designs.bbq.design, acc = new Map(designs.bbq.accessories.map((a) => [a.id, a]));
      const whole = buildBbq(d, designs.bbq.palette, acc, null, false), kids = [...whole.children], pcs = bbqPieces(d);
      const isl = pcs.filter((x) => x.tag === "bbq"), pit = pcs.filter((x) => x.tag === "firepit");
      bbqFeet.slice(0, d.islands.length).forEach((s, i) => addPiece(s, shadowed(kids[i]), boxCenter([isl[i].pts]), d.islands.length > 1 ? `BBQ island ${i + 1}` : "BBQ island"));
      pitFeet.slice(0, d.firepits.length).forEach((s, i) => addPiece(s, shadowed(kids[d.islands.length + i]), boxCenter([pit[i].pts]), d.firepits.length > 1 ? `Fire pit ${i + 1}` : "Fire pit"));
    }
    for (const pp of plantPieces) {
      const g = new THREE.Group(); g.add(pp.inner); addHitBox(g); g.userData.model = pp.key; models.set(pp.key, g); yard.add(g);
      pieceName.set(pp.key, pp.name); pieceStart.set(pp.key, { x: pp.x, z: pp.z, rot: 0 }); place(pp.key, { x: pp.x, z: pp.z, rot: 0 });
    }
    for (const pp of postPieces) {
      const g = pp.g, at = { x: g.position.x, z: g.position.z, rot: 0 }; g.position.set(0, 0, 0);
      const w = new THREE.Group(); w.add(shadowed(g)); addHitBox(w); w.userData.model = pp.key; models.set(pp.key, w); yard.add(w);
      pieceName.set(pp.key, "Patio post"); pieceStart.set(pp.key, at); place(pp.key, at);
    }
    setHasPlants(plantPieces.length > 0 || postPieces.length > 0);
    setPieceLabel(Object.fromEntries(pieceName));
    const onDrawing = (k: Kind) => k === "pergola" ? pergolaFeet.some((s) => !s.designIdx) : bbqFeet.length > 0 || pitFeet.length > 0;
    if (designs.pergola && !onDrawing("pergola")) {
      const g = new THREE.Group(); g.add(shadowed(buildPergola(designs.pergola.design, designs.pergola.palette))); addHitBox(g); g.userData.model = "pergola";
      models.set("pergola", g); yard.add(g);
    }
    if (designs.bbq && !onDrawing("bbq")) {
      // islands and fire pits are separate pieces, so either can be moved or taken out on its own; both start where the design has them
      const d = designs.bbq.design, b = bbqBounds(d), acc = new Map(designs.bbq.accessories.map((a) => [a.id, a]));
      const parts: [Kind, typeof d][] = d.islands.length && d.firepits.length ? [["bbq", { ...d, firepits: [] }], ["firepit", { ...d, islands: [], items: [] }]] : [[d.islands.length ? "bbq" : "firepit", d]];
      for (const [k, dd] of parts) {
        const inner = buildBbq(dd, designs.bbq.palette, acc, null, false); inner.position.set(-(b.minX + b.maxX) / 2, 0, -(b.minZ + b.maxZ) / 2);
        const g = new THREE.Group(); g.add(inner); addHitBox(g); g.userData.model = k; models.set(k, g); yard.add(g);
      }
    }
    // not added yet (or taken out): every design starts out of the yard until the rep adds it (David 2026-12-03)
    const gone = new Set<MKey>([...models.keys()].filter((k) => isKind(k) && !data.models?.some((m) => m.kind === k && !m.hidden)));
    for (const k of ([...models.keys()].filter(isKind) as Kind[]).sort((a, b) => Number(a === "firepit") - Number(b === "firepit"))) {
      const saved = data.models?.find((m) => m.kind === k && !m.hidden && !m.auto), auto = autoFor(k);
      if (!saved && !auto && !gone.has(k) && !(k === "firepit" && models.has("bbq"))) missing.push(k);
      place(k, saved ? toWorld(saved) : auto ?? fallback(k));
      models.get(k)!.visible = !gone.has(k);
    }
    // pergola areas with no design to drop in still get a pergola sized to the area
    const areaPergolas: THREE.Object3D[] = [];
    for (const s of shapes.filter((x) => x.kind === "area" && kindOf(x, products) === "pergola" && !x.design && !x.designIdx)) {
      const pts = ft.get(s.id)!; if (pts.length < 3) continue;
      const one = autoSpot("pergola", [s], ft, products, { pergola: null, bbq: null }, houses[0] ?? null)!;
      const a = (one.rot * Math.PI) / 180, ca = Math.cos(-a), sa = Math.sin(-a);
      const rx = pts.map(([x, z]) => x * ca - z * sa), rz = pts.map(([x, z]) => x * sa + z * ca);
      const W = Math.max(6, Math.min(40, Math.max(...rx) - Math.min(...rx))), D = Math.max(6, Math.min(40, Math.max(...rz) - Math.min(...rz)));
      const g = shadowed(buildPergola({ width: W, depth: D, height: 9, mount: "freestanding", wall: "straight", top: "lattice", postColor: null, rafterColor: null, coverColor: null, ceilingColor: null, fan: null, light: null, fans: [], lights: [], notes: "", posts: null, privacy: [] },
        { post: "#8d8478", rafter: "#8d8478", cover: "#8d8478", ceiling: "#8d8478" }));
      g.position.set(one.x, groundAt(one.x, one.z), one.z); g.rotation.y = -a; yard.add(g); areaPergolas.push(g);
    }
    setNotes(missing.map((k) => k === "pergola" ? "No pergola area on the drawing, so the pergola is set beside the yard. Drag it where it goes." : `No BBQ symbol on the drawing, so the ${k === "firepit" ? "fire pit" : "BBQ"} is set beside the yard. Drag it where it goes.`));
    // the stand-ins give way to the real designs once they're added: the plain pergola in its area, the BBQ symbol
    const standIns = () => {
      for (const o of areaPergolas) o.visible = !(models.has("pergola") && !gone.has("pergola"));
      for (const o of symObjs) o.visible = !((models.has("bbq") && !gone.has("bbq") && !moved.has("bbq")) || bbqFeet.length > 0);
    };
    setRemoved(([...gone].filter((k) => models.has(k) && isKind(k))) as Kind[]);

    // ── camera ──
    const camera = new THREE.PerspectiveCamera(42, 1, 0.5, ext * 12);
    const controls = new OrbitControls(camera, cv);
    controls.enableDamping = true; controls.dampingFactor = 0.08; controls.minDistance = 5; controls.maxDistance = ext * 4; controls.maxPolarAngle = Math.PI * 0.49;
    // Eye level stands in the yard looking at the house (or up the drawing when there's no house)
    const hc = houses[0] ? centroid(houses[0]) : null, away = hc && Math.hypot(hc[0], hc[1]) > 3 ? [-hc[0] / Math.hypot(hc[0], hc[1]), -hc[1] / Math.hypot(hc[0], hc[1])] : [0, 1];
    const viewFor = (v: ViewName) => {
      // tall phone screens see less across, so step back
      const k = Math.max(1, 0.85 / Math.max(0.3, camera.aspect));
      if (v === "eye") return { pos: new THREE.Vector3(away[0] * ext * 0.45, 5.5, away[1] * ext * 0.45), t: new THREE.Vector3(-away[0] * ext * 0.2, 4.5, -away[1] * ext * 0.2) };
      const t = new THREE.Vector3(0, 0, 0);
      const pos = v === "top" ? new THREE.Vector3(0, (ext * 1.35 + 10) * k, 0.01) : new THREE.Vector3((ext * 0.55 + 8) * k, (ext * 0.6 + 10) * k, (ext * 0.75 + 12) * k);
      return { pos, t };
    };
    const setView = (v: ViewName) => { const { pos, t } = viewFor(v); camera.position.copy(pos); controls.target.copy(t); controls.update(); };
    const resize = () => { const w = el.clientWidth || 1, h = el.clientHeight || 1; renderer.setSize(w, h, false); camera.aspect = w / h; camera.updateProjectionMatrix(); };
    resize();
    setView("corner");
    const ro = new ResizeObserver(resize); ro.observe(el);

    // ── selection box + dragging a model across the ground ──
    const boxHelper = new THREE.BoxHelper(new THREE.Object3D(), 0xf59e0b); boxHelper.visible = false; scene.add(boxHelper);
    let sel: MKey | null = null;
    const select = (k: MKey | null) => { sel = k; setSelected(k); const g = k ? models.get(k) : null; boxHelper.visible = !!g; if (g) boxHelper.setFromObject(g); };
    /** A piece changed: its footprint on the drawing follows (feet back in the drawing's own grid). */
    /** plants deleted here, per shape: the drawing drops that spot, so later spots of the same shape move up one */
    const plantGone = new Map<string, number[]>();
    const savePiece = (k: MKey, gone = false) => {
      const p = spots.get(k)!;
      let id = k.slice(2);
      if (k.startsWith("p:")) {
        const [sid, n] = id.split(":"), i = Number(n), was = plantGone.get(sid) ?? [];
        id = `${sid}:${i - was.filter((j) => j < i).length}`;
        if (gone) plantGone.set(sid, [...was, i]);
      } else if (k.startsWith("q:")) id = `post:${id}`;
      latest.current.onPiece?.({ id, x: p.x + cx, z: p.z + cz, rot: p.rot, gone });
    };
    const save = () => {
      const out: ModelSpot[] = ([...spots].filter(([k]) => isKind(k)) as [Kind, Placed][]).map(([kind, p]) => ({ kind, at: fr.toLL([p.x + cx, p.z + cz]), rot: Math.round(p.rot * 10) / 10 }));
      // only the ones moved by hand are kept, so the rest keep following the pergola area / BBQ symbol
      // added ones are kept (not added = left out); ones not moved by hand keep following the pergola area / BBQ symbol
      latest.current.onModels(out.filter((m) => !gone.has(m.kind)).map((m) => (moved.has(m.kind) ? m : { ...m, auto: true })));
      standIns();
    };
    const moved = new Set<MKey>((data.models ?? []).filter((m) => !m.hidden && !m.auto).map((m) => m.kind));
    standIns();
    const ray = new THREE.Raycaster(), ndc = new THREE.Vector2(), groundPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
    const setRay = (e: PointerEvent) => { const r = cv.getBoundingClientRect(); ndc.set(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1); ray.setFromCamera(ndc, camera); };
    const modelAt = (e: PointerEvent): MKey | null => {
      setRay(e);
      const hit = ray.intersectObjects([...models.values()].filter((g) => g.visible), true)[0];
      let o: THREE.Object3D | null = hit?.object ?? null;
      while (o) { if (o.userData.model) return o.userData.model as MKey; o = o.parent; }
      return null;
    };
    let down: { x: number; y: number; k: MKey | null; grab: THREE.Vector3 | null; moved: boolean; id: number } | null = null;
    const onDown = (e: PointerEvent) => {
      if (e.button !== 0 && e.pointerType === "mouse") return;
      if (down) { down = null; controls.enabled = true; return; } // a second finger: let it pinch
      const k = modelAt(e);
      down = { x: e.clientX, y: e.clientY, k, grab: null, moved: false, id: e.pointerId };
      if (k && k === sel && canEdit && !k.startsWith("q:")) {
        const p = new THREE.Vector3(); if (ray.ray.intersectPlane(groundPlane, p)) { const s = spots.get(k)!; down.grab = new THREE.Vector3(p.x - s.x, 0, p.z - s.z); }
        controls.enabled = false; cv.setPointerCapture(e.pointerId);
      }
    };
    const onMove = (e: PointerEvent) => {
      if (!down || e.pointerId !== down.id) return;
      if (Math.hypot(e.clientX - down.x, e.clientY - down.y) > 6) down.moved = true;
      if (!down.grab || !down.k || !down.moved) return;
      setRay(e);
      const p = new THREE.Vector3(); if (!ray.ray.intersectPlane(groundPlane, p)) return;
      const s = spots.get(down.k)!;
      place(down.k, { x: Math.round((p.x - down.grab.x) * 2) / 2, z: Math.round((p.z - down.grab.z) * 2) / 2, rot: s.rot });
      boxHelper.setFromObject(models.get(down.k)!);
    };
    const onUp = (e: PointerEvent) => {
      if (!down || e.pointerId !== down.id) return;
      const d = down; down = null; controls.enabled = true;
      if (d.grab && d.moved && d.k) { if (isKind(d.k)) { moved.add(d.k); save(); } else savePiece(d.k); return; }
      if (!d.moved) select(d.k);
    };
    cv.addEventListener("pointerdown", onDown, { capture: true });
    cv.addEventListener("pointermove", onMove);
    cv.addEventListener("pointerup", onUp);
    cv.addEventListener("pointercancel", onUp);

    api.current = {
      view: setView,
      turn: (deg) => {
        if (!sel) return; const s = spots.get(sel)!; place(sel, { ...s, rot: (((s.rot + deg) % 360) + 360) % 360 }); boxHelper.setFromObject(models.get(sel)!);
        if (isKind(sel)) { moved.add(sel); save(); } else savePiece(sel);
      },
      reset: () => {
        if (!sel) return;
        if (!isKind(sel)) { place(sel, pieceStart.get(sel)!); boxHelper.setFromObject(models.get(sel)!); savePiece(sel); return; }
        moved.delete(sel); place(sel, autoFor(sel) ?? fallback(sel)); boxHelper.setFromObject(models.get(sel)!); save();
      },
      remove: () => {
        if (!sel) return; const k = sel; models.get(k)!.visible = false; select(null);
        if (!isKind(k)) { savePiece(k, true); return; } // a piece on the drawing: its footprint comes off the drawing too
        gone.add(k); setRemoved(([...gone].filter(isKind)) as Kind[]); save();
      },
      restore: (k) => { if (!models.has(k)) return; models.get(k)!.visible = true; gone.delete(k); setRemoved(([...gone].filter(isKind)) as Kind[]); select(k); save(); boxHelper.setFromObject(models.get(k)!); },
      yard: () => yard,
      shots: (mine) => {
        const own = camera.clone(), size = renderer.getSize(new THREE.Vector2()), ratio = renderer.getPixelRatio(), box = boxHelper.visible;
        boxHelper.visible = false; renderer.setPixelRatio(1); renderer.setSize(GUIDE_W, GUIDE_H, false);
        const tags: Tag[] = [...models].filter(([k, g]) => g.visible && (isKind(k) || k.startsWith("f:"))).map(([k, g]) => {
          const s = k.startsWith("f:") ? shapes.find((x) => x.id === k.slice(2)) : null, kind = s?.design ?? (k as Kind), at = spots.get(k)!;
          const pd = kind !== "pergola" ? null : s?.designIdx ? designs.pergola?.more?.find((m) => m.index === s.designIdx)?.design : designs.pergola?.design;
          return { text: kind === "pergola" ? "Pergola" : kind === "firepit" ? "Fire pit" : "Outdoor kitchen", sub: pd?.width && pd.depth ? `${pd.width}' × ${pd.depth}'` : undefined, at: [at.x, new THREE.Box3().setFromObject(g).max.y, at.z] };
        });
        // what the customer should see (small things count for more than their size, so a putting green isn't lost), and what could hide it
        const see: Spot[] = [], pts: THREE.Vector3[] = [], blocks: Block[] = [];
        const tall = (line: XY[], h: number, closed = false) => line.forEach((a, i) => { const b = line[i + 1] ?? (closed ? line[0] : null); if (b) blocks.push({ a, b, h }); });
        for (const s of shapes) {
          const p = ft.get(s.id)!, k = kindOf(s, products);
          if (s.kind === "text" || !p.length || ["dimension", "demo", "drip", "door", "reference", "reference_line", "line_outline"].includes(k) || (k === "outline" && !s.fill)) continue;
          if (k === "house") { tall(p, WALL_H * (s.stories === 2 ? 2 : 1) + 1, true); continue; }
          if (k === "structure" || k === "fence" || k === "wall") { tall(p, k === "wall" ? (s.wallH ?? 19) / 12 : s.houseWall ? WALL_H : YARD_WALL_H, s.kind === "area"); if (k !== "wall") continue; }
          if (s.kind === "area" && p.length > 2) {
            const net = netOf(s, p), xs = p.map((q) => q[0]), zs = p.map((q) => q[1]), x0 = Math.min(...xs), z0 = Math.min(...zs), dx = Math.max(...xs) - x0, dz = Math.max(...zs) - z0, on: XY[] = [];
            for (let i = 0; i < 12; i++) for (let j = 0; j < 12; j++) { const q: XY = [x0 + ((i + 0.5) / 12) * dx, z0 + ((j + 0.5) / 12) * dz]; if (net.some(([o, ...hs]) => pointInPoly(q, o) && !hs.some((h) => pointInPoly(q, h)))) on.push(q); }
            const w = Math.sqrt(Math.max(1, net.reduce((n, [o, ...hs]) => n + polyArea(o) - hs.reduce((m, h) => m + polyArea(h), 0), 0)));
            for (const q of on) see.push({ p: q, w: w / on.length });
          } else if (s.kind === "count") for (const [i, q] of p.entries()) {
            see.push({ p: q, w: 1 });
            // as wide and tall as its 3D plant
            const plant = k === "tree" ? models.get(`p:${s.id}:${i}`) : null, size = plant?.visible ? new THREE.Box3().setFromObject(plant) : null;
            if (size && size.max.y > 3) { const r = (size.max.x - size.min.x) * 0.4, h = size.max.y; blocks.push({ a: [q[0] - r, q[1]], b: [q[0] + r, q[1]], h }, { a: [q[0], q[1] - r], b: [q[0], q[1] + r], h }); }
          }
          for (const [x, z] of p) pts.push(new THREE.Vector3(x, 0, z));
        }
        for (const t of tags) { see.push({ p: [t.at[0], t.at[2]], w: 10 }); pts.push(new THREE.Vector3(t.at[0], 0, t.at[2])); }
        if (!pts.length) for (const h of [...houses, ...ft.values()]) for (const [x, z] of h) pts.push(new THREE.Vector3(x, 0, z));
        const front = facingYard(houses, see), angle = bestAngle(front, see, blocks), names = { of: (s: Shape) => kindOf(s, products), symbol: (s: Shape) => { const id = s.sym ?? (s.items[0] ? products.get(s.items[0].productId)?.symbol : null); return (id && symbols.get(id)?.name) || null; } };
        const out = (["3d", "top"] as const).map((view): YardShot => {
          let cam: THREE.PerspectiveCamera;
          if (view === "3d" && mine) { cam = own; cam.aspect = GUIDE_W / GUIDE_H; cam.updateProjectionMatrix(); cam.updateMatrixWorld(); }
          else cam = fitCamera(pts, front, angle, view, ext);
          // the top view's camera is high above the haze
          const fog = scene.fog; if (view === "top") scene.fog = null;
          renderer.render(scene, cam); scene.fog = fog;
          return { view, image: cv.toDataURL("image/jpeg", 0.88), labels: view === "top" ? yardLabels({ shapes, ft, houses, front, netOf, groundAt, names, tags, camera: cam, yard }) : [] };
        });
        renderer.setPixelRatio(ratio); renderer.setSize(size.x, size.y, false); boxHelper.visible = box; renderer.render(scene, camera);
        return out;
      },
      picture: () => {
        boxHelper.visible = false; renderer.render(scene, camera);
        const url = cv.toDataURL("image/jpeg", 0.9); boxHelper.visible = !!sel; return url;
      },
    };

    renderer.setAnimationLoop(() => { controls.update(); renderer.render(scene, camera); });
    return () => {
      renderer.setAnimationLoop(null); ro.disconnect(); controls.dispose();
      cv.removeEventListener("pointerdown", onDown, { capture: true } as EventListenerOptions);
      cv.removeEventListener("pointermove", onMove); cv.removeEventListener("pointerup", onUp); cv.removeEventListener("pointercancel", onUp);
      scene.traverse((o) => {
        const m = o as THREE.Mesh; m.geometry?.dispose();
        const mm = m.material as THREE.Material | THREE.Material[] | undefined;
        (Array.isArray(mm) ? mm : mm ? [mm] : []).forEach((x) => { (x as THREE.MeshStandardMaterial).map?.dispose(); x.dispose(); });
      });
      texCache.forEach((t) => t.dispose()); texCache.clear();
      renderer.dispose(); cv.remove(); api.current = null;
    };
    // Built once when opened: the drawing doesn't change while the 3D view is up.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const savePicture = () => {
    const url = api.current?.picture(); if (!url) return;
    const a = document.createElement("a"); a.href = url; a.download = "yard-3d.jpg"; a.click();
  };
  const btn = "rounded-xl px-3 py-2 text-sm font-semibold shadow-sm active:scale-[.98]";
  const modelName = (k: Kind) => (k === "pergola" ? "Pergola" : k === "firepit" ? "Fire pit" : "BBQ island");
  const quoteOf = (k: Kind) => (k === "pergola" ? designs.pergola?.quote : designs.bbq?.quote);
  const label = !selected ? "" : isKind(selected) ? `${modelName(selected)}${quoteOf(selected) ? ` (quote #${quoteOf(selected)})` : ""}` : pieceLabel[selected] ?? "";
  return (
    <div className="fixed inset-0 z-[1200] flex flex-col bg-[#dfe9f3]" data-testid="yard-3d">
      <header className="flex items-center gap-2 bg-white px-2 pb-2 pt-[calc(0.5rem+env(safe-area-inset-top))] shadow-sm sm:px-3">
        <button onClick={onClose} className="rounded-xl px-3 py-2 text-sm font-semibold text-violet-700 hover:bg-violet-50">‹ {backLabel}</button>
        <h2 className="min-w-0 flex-1 truncate text-center text-base font-bold text-slate-900">3D view</h2>
        <ArButton name="Yard design" label="📱 In your yard" getModel={() => api.current?.yard() ?? null}
          className={`${btn} bg-violet-700 text-white disabled:opacity-60`} />
        <button onClick={savePicture} className={`${btn} border border-slate-300 bg-white text-slate-800`} aria-label="Save picture">⤓<span className="hidden sm:inline"> Picture</span></button>
      </header>
      <div className="relative min-h-0 flex-1">
        <div ref={host} className="absolute inset-0" />
        {failed && <p className="absolute inset-x-4 top-6 rounded-xl bg-white p-4 text-center text-sm text-slate-700 shadow">This device couldn&apos;t start 3D. Try again in Safari or Chrome.</p>}
        <div className="absolute left-1/2 top-3 flex -translate-x-1/2 gap-1 rounded-2xl bg-white/90 p-1 shadow">
          {(["corner", "top", "eye"] as const).map((v) => (
            <button key={v} onClick={() => api.current?.view(v)} className="whitespace-nowrap rounded-xl px-3 py-1.5 text-sm font-semibold text-slate-700 hover:bg-slate-100">{v === "corner" ? "Corner" : v === "top" ? "Top" : "Eye level"}</button>))}
        </div>
        {removed.length > 0 && !selected && <div className="absolute inset-x-3 top-16 mx-auto flex max-w-md flex-wrap justify-center gap-1.5" data-testid="removed-models">{removed.map((k) => (
          canEdit && <button key={k} onClick={() => api.current?.restore(k)} className="rounded-xl bg-white/95 px-3 py-2 text-sm font-semibold text-violet-700 shadow" data-testid={`add-${k}`}>
            ＋ Add {k === "bbq" ? "BBQ island" : modelName(k).toLowerCase()}{quoteOf(k) ? ` (quote #${quoteOf(k)})` : ""}</button>))}</div>}
        {notes.length > 0 && !selected && !removed.length && <div className="absolute inset-x-3 top-16 mx-auto max-w-md space-y-1">{notes.map((n) => <p key={n} className="rounded-xl bg-amber-50/95 px-3 py-2 text-xs text-amber-900 shadow">{n}</p>)}</div>}
        <div className="absolute inset-x-0 bottom-[calc(0.75rem+env(safe-area-inset-bottom))] flex justify-center px-3">
          {selected ? (
            <div className="flex max-w-full flex-wrap items-center justify-center gap-2 rounded-2xl bg-white/95 p-2 shadow-lg">
              <span className="px-2 text-sm font-bold text-slate-900">{label}</span>
              {canEdit && <>
                {!selected.startsWith("p:") && !selected.startsWith("q:") && <>
                <button onClick={() => api.current?.turn(-15)} className={`${btn} border border-slate-300 bg-white text-slate-800`} aria-label="Turn left">⟲ 15°</button>
                <button onClick={() => api.current?.turn(15)} className={`${btn} border border-slate-300 bg-white text-slate-800`} aria-label="Turn right">⟳ 15°</button>
                <button onClick={() => api.current?.turn(90)} className={`${btn} border border-slate-300 bg-white text-slate-800`}>90°</button>
                </>}
                {!selected.startsWith("q:") && <button onClick={() => api.current?.reset()} className={`${btn} border border-slate-300 bg-white text-slate-800`}>Put back</button>}
                <button onClick={() => api.current?.remove()} className={`${btn} border border-red-200 bg-red-50 text-red-700`} data-testid="model-remove">🗑 Delete</button>
              </>}
              <span className="w-full text-center text-xs text-slate-500">{selected.startsWith("q:") ? "Delete takes this post out. Put posts back on the patio in the drawing." : canEdit ? "Drag it to move it. Tap the ground when you're done." : "Tap the ground to let go."}</span>
            </div>
          ) : (
            <div className="flex flex-col items-center gap-2">
              {drawing && !failed && <button onClick={() => setRealistic(true)} className="min-h-12 whitespace-nowrap rounded-2xl bg-violet-700 px-6 text-base font-bold text-white shadow-lg active:scale-[.98]" data-testid="realistic-open">✨ Make it realistic</button>}
              <p className="pointer-events-none rounded-full bg-white/85 px-4 py-1.5 text-center text-xs font-medium text-slate-700 shadow">
                Drag to turn · pinch to zoom{canEdit && (designs.pergola || designs.bbq || hasPlants) ? " · tap one to move or delete it" : ""}</p>
            </div>
          )}
        </div>
      </div>
      {realistic && drawing && <RealisticPanel drawing={drawing} canMake={canEdit} designKey={designKeyOf(data.shapes, data.models)} shots={(mine) => api.current?.shots(mine) ?? []} onClose={() => setRealistic(false)} />}
    </div>
  );
}
