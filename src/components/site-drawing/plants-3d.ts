/**
 * 3D plant models for View in 3D (David 2026-12-06): one simple, clean model per PLANT_MODELS look, same model style as
 * the pergola designer (not photo-real). Units are feet, y up; each model stands on (0, 0, 0).
 * `d` is the symbol's size on the drawing (its width in feet): the canopy / spread follows it, within sensible limits.
 */
import * as THREE from "three";
import { bloomColor, plantModel, type PlantModelKey } from "@/lib/plant-models";

const mat = (hex: string, extra: THREE.MeshStandardMaterialParameters = {}) => new THREE.MeshStandardMaterial({ color: new THREE.Color(hex), roughness: 0.85, metalness: 0, ...extra });
const flat = (hex: string) => mat(hex, { flatShading: true });
const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));
/** A small repeatable random from the seed, so every plant in a row isn't a copy of the next. */
const rnd = (seed: number) => { let s = (seed * 9301 + 49297) % 233280; return () => { s = (s * 9301 + 49297) % 233280; return s / 233280; }; };

function add(g: THREE.Group, geo: THREE.BufferGeometry, m: THREE.Material, x = 0, y = 0, z = 0) { const o = new THREE.Mesh(geo, m); o.position.set(x, y, z); g.add(o); return o; }
/** A limb from a to b (a cylinder between two points). */
function limb(g: THREE.Group, a: THREE.Vector3, b: THREE.Vector3, r0: number, r1: number, m: THREE.Material, seg = 7) {
  const len = a.distanceTo(b), o = new THREE.Mesh(new THREE.CylinderGeometry(r1, r0, len, seg), m);
  o.position.copy(a).add(b).multiplyScalar(0.5);
  o.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), b.clone().sub(a).normalize());
  g.add(o); return o;
}
function flowers(g: THREE.Group, color: string, n: number, r: number, y0: number, y1: number, rand: () => number, size: number) {
  const fm = mat(color, { roughness: 0.6 }), fg = new THREE.SphereGeometry(size, 6, 4);
  for (let i = 0; i < n; i++) { const a = i * 2.39996, rr = r * Math.sqrt((i + 0.5) / n); add(g, fg, fm, Math.cos(a) * rr, y0 + (y1 - y0) * (0.4 + 0.6 * rand()) * (1 - (rr / r) * 0.4), Math.sin(a) * rr); }
}

// ───────────── trees ─────────────
function shadeTree(d: number, rand: () => number) {
  const g = new THREE.Group(), w = Math.max(d, 6), bark = mat("#6b4a32"), leaf = flat("#4f7d36");
  const h = w * 0.45 + 2; add(g, new THREE.CylinderGeometry(Math.max(0.2, w * 0.04), Math.max(0.3, w * 0.06), h, 8), bark, 0, h / 2, 0);
  const r = w * 0.36;
  for (const [ox, oy, oz, k] of [[0, 0.35, 0, 1], [r * 0.55, 0, r * 0.2, 0.75], [-r * 0.45, 0.05, -r * 0.35, 0.8], [r * 0.1, 0.1, -r * 0.6, 0.7]] as const)
    add(g, new THREE.IcosahedronGeometry(r * k, 1), leaf, ox, h + r * 0.4 + oy * r, oz);
  void rand; return g;
}
function mesquite(d: number, rand: () => number) {
  const g = new THREE.Group(), w = Math.max(d, 8), bark = mat("#4a3426"), leaf = flat("#6f8f3a"), h = clamp(w * 0.4, 4.5, 9);
  // two or three leaning, twisty trunks
  for (let i = 0; i < 3; i++) {
    const a = (i / 3) * Math.PI * 2 + rand(), lean = w * 0.18;
    const p0 = new THREE.Vector3(0, 0, 0), p1 = new THREE.Vector3(Math.cos(a) * lean * 0.4, h * 0.45, Math.sin(a) * lean * 0.4), p2 = new THREE.Vector3(Math.cos(a + 0.4) * lean, h * 0.85, Math.sin(a + 0.4) * lean);
    limb(g, p0, p1, w * 0.04, w * 0.03, bark); limb(g, p1, p2, w * 0.03, w * 0.018, bark);
  }
  // wide, flat, airy canopy
  const r = w * 0.48;
  for (let i = 0; i < 9; i++) {
    const a = (i / 9) * Math.PI * 2 + rand() * 0.5, rr = i === 0 ? 0 : r * (0.45 + rand() * 0.35);
    const b = add(g, new THREE.IcosahedronGeometry(r * (0.38 + rand() * 0.12), 1), leaf, Math.cos(a) * rr, h + 0.6 + rand() * 0.8, Math.sin(a) * rr); b.scale.y = 0.42;
  }
  return g;
}
function paloVerde(d: number, rand: () => number) {
  const g = new THREE.Group(), w = Math.max(d, 8), bark = mat("#7f9a3c"), leaf = mat("#a9c25a", { flatShading: true, transparent: true, opacity: 0.88 }), h = clamp(w * 0.45, 5, 10);
  const top = new THREE.Vector3(0, h * 0.45, 0); limb(g, new THREE.Vector3(0, 0, 0), top, w * 0.045, w * 0.035, bark);
  const r = w * 0.45;
  for (let i = 0; i < 5; i++) {
    const a = (i / 5) * Math.PI * 2 + rand() * 0.6, e = new THREE.Vector3(Math.cos(a) * r * 0.6, h * (0.85 + rand() * 0.15), Math.sin(a) * r * 0.6);
    limb(g, top, e, w * 0.025, w * 0.012, bark);
  }
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2 + rand() * 0.4, rr = i === 0 ? 0 : r * (0.4 + rand() * 0.35);
    const b = add(g, new THREE.IcosahedronGeometry(r * (0.34 + rand() * 0.1), 1), leaf, Math.cos(a) * rr, h + 0.4 + rand() * 0.6, Math.sin(a) * rr); b.scale.y = 0.55;
  }
  flowers(g, "#facc15", 60, r * 0.95, h - 0.2, h + r * 0.45, rand, w * 0.025);
  return g;
}
function citrus(d: number, rand: () => number) {
  const g = new THREE.Group(), w = clamp(Math.max(d, 5), 5, 16), bark = mat("#5b4330"), leaf = flat("#2f6b2a"), h = 1.8;
  add(g, new THREE.CylinderGeometry(w * 0.035, w * 0.05, h, 8), bark, 0, h / 2, 0);
  const r = w * 0.5, ball = add(g, new THREE.IcosahedronGeometry(r, 2), leaf, 0, h + r * 0.85, 0); ball.scale.y = 0.95;
  const fm = mat("#f97316", { roughness: 0.5 }), fg = new THREE.SphereGeometry(w * 0.045, 8, 6);
  for (let i = 0; i < 26; i++) {
    const u = rand() * Math.PI * 2, v = Math.acos(1 - rand() * 1.4), x = Math.sin(v) * Math.cos(u), y = Math.cos(v), z = Math.sin(v) * Math.sin(u);
    add(g, fg, fm, x * r * 0.98, h + r * 0.85 + y * r * 0.93, z * r * 0.98);
  }
  return g;
}
/** A drooping frond as one ribbon: it leaves the crown at `up` radians and bends down along its length, folded into a V. */
function frond(len: number, width: number, up: number, droop: number, taper = 0.75, fold = 0.25) {
  const st = 8, pos: number[] = [], idx: number[] = [];
  let px = 0, py = 0;
  for (let i = 0; i <= st; i++) {
    const t = i / st, ang = up - t * droop, w = width * (t < 0.15 ? 0.3 + t * 4.6 : 1 - (t - 0.15) * taper) / 2;
    pos.push(px, py - w * fold, -w, px, py, 0, px, py - w * fold, w);
    if (i < st) { const step = len / st; px += Math.cos(ang) * step; py += Math.sin(ang) * step; }
  }
  for (let i = 0; i < st; i++) { const a = i * 3; idx.push(a, a + 3, a + 1, a + 1, a + 3, a + 4, a + 1, a + 4, a + 2, a + 2, a + 4, a + 5); }
  const g = new THREE.BufferGeometry(); g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(idx); g.computeVertexNormals();
  return g;
}
function crown(g: THREE.Group, top: THREE.Vector3, n: number, len: number, width: number, leaf: THREE.Material, rand: () => number, fold: number, droop = 1.1) {
  for (let i = 0; i < n; i++) {
    const ring = i % 3, up = ring === 0 ? 0.9 : ring === 1 ? 0.35 : -0.15, m = new THREE.Mesh(frond(len * (0.85 + rand() * 0.25), width, up + (rand() - 0.5) * 0.2, droop + rand() * 0.4, 0.75, fold), leaf);
    m.position.copy(top); m.rotation.y = (i / n) * Math.PI * 2 + rand() * 0.25; g.add(m);
  }
}
function fanPalm(d: number, rand: () => number) {
  const g = new THREE.Group(), w = clamp(Math.max(d, 7), 7, 14), h = clamp(w * 2.2, 14, 26), bark = mat("#7b6250"), skirt = flat("#9a7f55"), leaf = mat("#4f8a3a", { flatShading: true, side: THREE.DoubleSide });
  const top = new THREE.Vector3(0.4, h, 0.2);
  limb(g, new THREE.Vector3(0, 0, 0), top, 0.55, 0.4, bark, 10);
  add(g, new THREE.CylinderGeometry(0.9, 0.55, 2.8, 10), skirt, 0.38, h - 1.5, 0.19);
  // fan leaves: short, wide, round-ended
  crown(g, top, 18, w * 0.5, w * 0.34, leaf, rand, 0.15);
  return g;
}
function datePalm(d: number, rand: () => number) {
  const g = new THREE.Group(), w = clamp(Math.max(d, 8), 8, 22), h = clamp(w * 0.9, 8, 20), bark = mat("#8a6b4a", { flatShading: true }), leaf = mat("#4d7f34", { side: THREE.DoubleSide, flatShading: true });
  add(g, new THREE.CylinderGeometry(0.85, 1.05, h, 9), bark, 0, h / 2, 0);
  for (let k = 0; k < Math.floor(h / 1.2); k++) { const ring = add(g, new THREE.TorusGeometry(0.98 - k * 0.012, 0.09, 4, 9), bark, 0, 0.6 + k * 1.2, 0); ring.rotation.x = Math.PI / 2; }
  // feather fronds: long and narrow
  crown(g, new THREE.Vector3(0, h, 0), 21, w * 0.55, w * 0.13, leaf, rand, 0.45, 0.75);
  return g;
}

function pygmyPalm(d: number, rand: () => number) {
  const g = new THREE.Group(), w = clamp(Math.max(d, 5), 5, 12), bark = mat("#6e5a45", { flatShading: true }), leaf = mat("#3f7a34", { side: THREE.DoubleSide, flatShading: true });
  // 3 or 4 thin trunks from one base, leaning out a little, each with its own small feather crown
  const n = d >= 7 ? 4 : 3;
  for (let i = 0; i < n; i++) {
    const a = (i / n) * Math.PI * 2 + rand() * 0.5, h = clamp(w * (0.7 + rand() * 0.35), 4, 10), lean = w * 0.3;
    const top = new THREE.Vector3(Math.cos(a) * lean, h, Math.sin(a) * lean);
    limb(g, new THREE.Vector3(Math.cos(a) * 0.5, 0, Math.sin(a) * 0.5), top, 0.26, 0.2, bark, 8);
    crown(g, top, 15, w * 0.32, w * 0.08, leaf, rand, 0.45, 0.9);
  }
  return g;
}
function ficusColumn(d: number, rand: () => number) {
  const g = new THREE.Group(), w = clamp(d, 2.5, 6), h = clamp(w * 3.2, 9, 18), leaf = flat("#3f6f2c"), bark = mat("#6b5a48");
  add(g, new THREE.CylinderGeometry(w * 0.06, w * 0.08, 1.2, 8), bark, 0, 0.6, 0);
  // stacked leafy balls, a little uneven, make one dense column
  const n = Math.ceil((h - 1.2 - w * 0.4) / (w * 0.28));
  for (let i = 0; i < n; i++) {
    const t = i / Math.max(1, n - 1), r = (w / 2) * (0.92 + rand() * 0.14) * (t > 0.85 ? 0.85 : 1);
    const b = add(g, new THREE.IcosahedronGeometry(r, 1), leaf, (rand() - 0.5) * w * 0.18, 1.2 + r * 0.8 + i * w * 0.28, (rand() - 0.5) * w * 0.18); b.scale.y = 0.85; b.rotation.y = rand() * 3;
  }
  return g;
}

// ───────────── cactus & succulents ─────────────
function saguaro(d: number, rand: () => number) {
  const g = new THREE.Group(), h = clamp(d * 2, 6, 22), r = clamp(h * 0.06, 0.5, 1.1), skin = flat("#5f8a4a");
  const ribbed = (rad: number, len: number) => new THREE.CylinderGeometry(rad, rad * 1.05, len, 12);
  add(g, ribbed(r, h - r), skin, 0, (h - r) / 2, 0); add(g, new THREE.SphereGeometry(r, 12, 6, 0, Math.PI * 2, 0, Math.PI / 2), skin, 0, h - r, 0);
  const arms = h >= 9 ? 2 : h >= 7 ? 1 : 0;
  for (let i = 0; i < arms; i++) {
    const side = i ? -1 : 1, ay = h * (0.42 + rand() * 0.15), out = r * 2.6, up = h * (0.22 + rand() * 0.1), ar = r * 0.72, a = rand() * 0.6 + (i ? Math.PI : 0);
    const arm = new THREE.Group(); arm.rotation.y = a; g.add(arm); void side;
    const elbow = add(arm, new THREE.CylinderGeometry(ar, ar, out, 10), skin, out / 2, ay, 0); elbow.rotation.z = Math.PI / 2;
    add(arm, new THREE.SphereGeometry(ar, 10, 8), skin, out, ay, 0);
    add(arm, ribbed(ar, up), skin, out, ay + up / 2, 0); add(arm, new THREE.SphereGeometry(ar, 10, 6, 0, Math.PI * 2, 0, Math.PI / 2), skin, out, ay + up, 0);
  }
  return g;
}
function barrel(d: number, rand: () => number) {
  const g = new THREE.Group(), w = clamp(d, 1, 3), skin = flat("#4f8a46");
  const b = add(g, new THREE.SphereGeometry(w / 2, 16, 10), skin, 0, w * 0.4, 0); b.scale.y = 0.95;
  const rib = mat("#3f6d38");
  for (let i = 0; i < 16; i++) { const t = new THREE.Mesh(new THREE.TorusGeometry(w / 2, w * 0.025, 4, 16, Math.PI), rib); t.rotation.y = (i / 16) * Math.PI * 2; t.rotation.z = Math.PI / 2; t.position.y = w * 0.4; t.scale.set(0.95, 1, 1); g.add(t); }
  flowers(g, "#facc15", 10, w * 0.18, w * 0.85, w * 0.9, rand, w * 0.06);
  return g;
}
function pricklyPear(d: number, rand: () => number) {
  const g = new THREE.Group(), w = clamp(d, 2, 6), pad = flat("#7aa35a"), pr = w * 0.22;
  const padGeo = new THREE.SphereGeometry(pr, 10, 8);
  const put = (x: number, y: number, z: number, ry: number, rz: number, k = 1) => { const p = add(g, padGeo, pad, x, y, z); p.scale.set(k, k * 1.25, 0.22 * k); p.rotation.set(0, ry, rz); return p; };
  put(0, pr * 1.2, 0, 0.2, 0);
  for (let i = 0; i < 5; i++) { const a = (i / 5) * Math.PI * 2 + rand(), rr = pr * 0.9; put(Math.cos(a) * rr, pr * (1.1 + rand() * 0.7), Math.sin(a) * rr, a + Math.PI / 2, (rand() - 0.5) * 0.9, 0.85); }
  for (let i = 0; i < 4; i++) { const a = (i / 4) * Math.PI * 2 + rand(); put(Math.cos(a) * pr * 0.6, pr * 2.6 + rand() * pr * 0.4, Math.sin(a) * pr * 0.6, a, (rand() - 0.5) * 0.6, 0.7); }
  const fruit = mat("#be185d"), fg = new THREE.SphereGeometry(pr * 0.12, 6, 4);
  for (let i = 0; i < 8; i++) { const a = rand() * Math.PI * 2; add(g, fg, fruit, Math.cos(a) * pr * 0.9, pr * (3.2 + rand() * 0.5), Math.sin(a) * pr * 0.9); }
  return g;
}
function ocotillo(d: number, rand: () => number) {
  const g = new THREE.Group(), h = clamp(d * 2, 8, 16), cane = mat("#6b6152"), leaf = flat("#7a9a45"), tip = mat("#dc2626", { roughness: 0.5 });
  for (let i = 0; i < 13; i++) {
    const a = (i / 13) * Math.PI * 2 + rand() * 0.3, lean = 0.12 + rand() * 0.22, len = h * (0.75 + rand() * 0.25);
    const end = new THREE.Vector3(Math.sin(lean) * Math.cos(a) * len, Math.cos(lean) * len, Math.sin(lean) * Math.sin(a) * len);
    const c = limb(g, new THREE.Vector3(0, 0, 0), end, 0.09, 0.05, cane, 5);
    const sleeve = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.17, len * 0.6, 5), leaf); sleeve.position.y = -len * 0.1; c.add(sleeve);
    const t = new THREE.Mesh(new THREE.ConeGeometry(0.12, 0.9, 6), tip); t.position.copy(end).add(end.clone().normalize().multiplyScalar(0.4)); t.quaternion.copy(c.quaternion); g.add(t);
  }
  return g;
}
function agave(d: number, rand: () => number) {
  const g = new THREE.Group(), w = clamp(d, 1.5, 6), leaf = flat("#8fae98"), inner = flat("#7f9c7a");
  for (let i = 0; i < 18; i++) {
    const ring = i < 10 ? 0 : 1, a = (i / (ring ? 8 : 10)) * Math.PI * 2 + ring * 0.35 + rand() * 0.1, len = w * (ring ? 0.42 : 0.55);
    const c = new THREE.Mesh(new THREE.ConeGeometry(w * 0.075, len, 4), ring ? inner : leaf); c.scale.z = 0.4;
    const arm = new THREE.Group(); arm.rotation.y = a; c.position.set(len * 0.32, len * 0.4, 0); c.rotation.z = -(ring ? 0.5 : 0.95); arm.add(c); g.add(arm);
  }
  return g;
}
function redYucca(d: number, rand: () => number) {
  const g = new THREE.Group(), w = clamp(d, 1.5, 4), leaf = flat("#5f7d5a"), stalk = mat("#7c4a3a"), fl = mat("#e11d48", { roughness: 0.5 });
  for (let i = 0; i < 28; i++) {
    const a = rand() * Math.PI * 2, lean = 0.15 + rand() * 0.55, len = w * (0.5 + rand() * 0.25);
    const end = new THREE.Vector3(Math.sin(lean) * Math.cos(a) * len, Math.cos(lean) * len, Math.sin(lean) * Math.sin(a) * len);
    limb(g, new THREE.Vector3(0, 0, 0), end, w * 0.02, w * 0.004, leaf, 3);
  }
  for (let i = 0; i < 4; i++) {
    const a = (i / 4) * Math.PI * 2 + rand(), lean = 0.12 + rand() * 0.15, len = w * (1.3 + rand() * 0.5);
    const end = new THREE.Vector3(Math.sin(lean) * Math.cos(a) * len, Math.cos(lean) * len, Math.sin(lean) * Math.sin(a) * len);
    limb(g, new THREE.Vector3(0, 0, 0), end, 0.035, 0.025, stalk, 4);
    for (let k = 0; k < 7; k++) { const t = 0.55 + k * 0.065, p = end.clone().multiplyScalar(t); add(g, new THREE.SphereGeometry(0.07, 5, 4), fl, p.x + (rand() - 0.5) * 0.12, p.y, p.z + (rand() - 0.5) * 0.12); }
  }
  return g;
}

// ───────────── shrubs & flowers ─────────────
function shrub(d: number, rand: () => number, color: string, bloom: string | null, low = false) {
  const g = new THREE.Group(), w = clamp(d, 1, low ? 6 : 5), leaf = flat(color), h = low ? Math.min(1.4, w * 0.3) : Math.min(3.2, w * 0.62);
  for (const [ox, oz, k] of [[0, 0, 0.5], [w * 0.2, w * 0.12, 0.36], [-w * 0.18, w * 0.1, 0.34], [w * 0.02, -w * 0.2, 0.35], [-w * 0.12, -w * 0.12, 0.3]] as const) {
    const b = add(g, new THREE.IcosahedronGeometry(w * k, 1), leaf, ox, h * 0.45, oz); b.scale.y = (h / w) * 1.15;
  }
  if (bloom) flowers(g, bloom, low ? 34 : 26, w * 0.44, h * 0.55, h * 0.98, rand, w * (low ? 0.045 : 0.05));
  return g;
}
function grass(d: number, rand: () => number) {
  const g = new THREE.Group(), w = clamp(d, 1.5, 5), blade = mat("#a8a25a", { flatShading: true }), plume = mat("#d6c79a");
  for (let i = 0; i < 46; i++) {
    const a = rand() * Math.PI * 2, lean = 0.1 + rand() * 0.75, len = w * (0.55 + rand() * 0.3);
    const end = new THREE.Vector3(Math.sin(lean) * Math.cos(a) * len, Math.cos(lean) * len * 0.9, Math.sin(lean) * Math.sin(a) * len);
    limb(g, new THREE.Vector3(Math.cos(a) * w * 0.05, 0, Math.sin(a) * w * 0.05), end, w * 0.012, w * 0.003, i % 3 ? blade : plume, 3);
  }
  return g;
}

/** The 3D model for one plant at the origin. `name` picks the flower colour for blooming looks; `seed` varies each copy. */
export function plantMesh(k: PlantModelKey, d: number, seed: number, name = ""): THREE.Group {
  const rand = rnd(seed + 1);
  const g = (() => {
    switch (k) {
      case "shade_tree": return shadeTree(d, rand);
      case "mesquite": return mesquite(d, rand);
      case "palo_verde": return paloVerde(d, rand);
      case "citrus": return citrus(d, rand);
      case "fan_palm": return fanPalm(d, rand);
      case "date_palm": return datePalm(d, rand);
      case "pygmy_palm": return pygmyPalm(d, rand);
      case "ficus_column": return ficusColumn(d, rand);
      case "saguaro": return saguaro(d, rand);
      case "barrel": return barrel(d, rand);
      case "prickly_pear": return pricklyPear(d, rand);
      case "ocotillo": return ocotillo(d, rand);
      case "agave": return agave(d, rand);
      case "red_yucca": return redYucca(d, rand);
      case "texas_sage": return shrub(d, rand, "#9aab92", bloomColor(k, name));
      case "flowering": return shrub(d, rand, ["#4f7d36", "#5d8c3f", "#46702f"][seed % 3], bloomColor(k, name));
      case "lantana": return shrub(d, rand, "#4f7d36", bloomColor(k, name), true);
      case "grass": return grass(d, rand);
      case "round_shrub": default: return shrub(d, rand, ["#4f7d36", "#5d8c3f", "#46702f"][seed % 3], null);
    }
  })();
  if (!plantModel(k).tree) g.rotation.y = seed * 2.4;
  g.traverse((c) => { if ((c as THREE.Mesh).isMesh) { c.castShadow = true; c.receiveShadow = true; } });
  return g;
}

/** The putting green cup & flag kit (David 2026-12-06): a black and white checkered flag about 2 ft tall over the cup. */
export function puttingFlag(): THREE.Group {
  const g = new THREE.Group();
  const cup = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.18, 0.02, 24), mat("#0b0b0b", { roughness: 0.9 })); cup.position.y = 0.075; g.add(cup);
  const rim = new THREE.Mesh(new THREE.TorusGeometry(0.19, 0.02, 6, 24), mat("#f8fafc")); rim.rotation.x = Math.PI / 2; rim.position.y = 0.08; g.add(rim);
  const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.018, 2, 8), mat("#f8fafc", { roughness: 0.4 })); pole.position.y = 1; g.add(pole);
  const tip = new THREE.Mesh(new THREE.SphereGeometry(0.03, 8, 6), mat("#f8fafc")); tip.position.y = 2.01; g.add(tip);
  // checkered cloth from a small canvas (4 x 3 squares); plain black if the browser can't draw one
  let flagMat: THREE.Material = mat("#111827", { side: THREE.DoubleSide });
  if (typeof document !== "undefined") {
    const cv = document.createElement("canvas"); cv.width = 64; cv.height = 48; const c = cv.getContext("2d");
    if (c) {
      for (let i = 0; i < 4; i++) for (let j = 0; j < 3; j++) { c.fillStyle = (i + j) % 2 ? "#ffffff" : "#111111"; c.fillRect(i * 16, j * 16, 16, 16); }
      const tex = new THREE.CanvasTexture(cv); tex.colorSpace = THREE.SRGBColorSpace; tex.magFilter = THREE.NearestFilter;
      flagMat = new THREE.MeshStandardMaterial({ map: tex, side: THREE.DoubleSide, roughness: 0.8 });
    }
  }
  const cloth = new THREE.Mesh(new THREE.PlaneGeometry(0.6, 0.42, 6, 1), flagMat);
  const pos = cloth.geometry.attributes.position as THREE.BufferAttribute;
  for (let i = 0; i < pos.count; i++) { const x = pos.getX(i) + 0.3; pos.setZ(i, Math.sin(x * 7) * 0.04 * x); }
  pos.needsUpdate = true; cloth.geometry.computeVertexNormals();
  cloth.position.set(0.32, 1.78, 0); g.add(cloth);
  g.traverse((o) => { if ((o as THREE.Mesh).isMesh) { o.castShadow = true; o.receiveShadow = true; } });
  return g;
}
