/**
 * 3D models for the Shapes library's objects (David 2026-12-10: "when I go to 3D they're just showing as blocks, make them
 * look like the actual thing"). One builder per object in src/lib/shape-library.ts, written in the same feet as its 2D
 * parts (x across, z down the drawing, y up), then moved so the drawn middle sits at (0, 0). Clean model look, like the
 * rest of View in 3D.
 */
import * as THREE from "three";
import { LIB_OBJECT_OFF } from "@/lib/shape-library";

const mats = new Map<string, THREE.MeshStandardMaterial>();
const M = (hex: string, rough = 0.8, metal = 0, extra: THREE.MeshStandardMaterialParameters = {}) => {
  const k = `${hex}|${rough}|${metal}|${JSON.stringify(extra)}`;
  let m = mats.get(k);
  if (!m) { m = new THREE.MeshStandardMaterial({ color: new THREE.Color(hex), roughness: rough, metalness: metal, ...extra }); mats.set(k, m); }
  return m;
};
const WOOD = () => M("#8b6b4a"), TEAK = () => M("#a47c55"), CUSHION = () => M("#e4ddcf", 0.95), CUSHION2 = () => M("#7c8a94", 0.95);
const DARK = () => M("#2f3337", 0.5, 0.5), STEEL = () => M("#b8bcc0", 0.3, 0.7), WHITE = () => M("#f4f2ee"), STONE = () => M("#cfc6b6");
const WATER = () => M("#3fa7d6", 0.12, 0.1), GLASS = () => M("#33475a", 0.1, 0.4), TIRE = () => M("#1f1f1f", 0.9);
const FLAME = () => M("#ffb347", 0.6, 0, { emissive: new THREE.Color("#ff8a1f"), emissiveIntensity: 2 });

type G = THREE.Group;
/** A box with its footprint x0..x0+w, z0..z0+d and its bottom at y0. */
function box(g: G, x0: number, z0: number, w: number, d: number, y0: number, h: number, m: THREE.Material) {
  const o = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m); o.position.set(x0 + w / 2, y0 + h / 2, z0 + d / 2); g.add(o); return o;
}
/** A box centred on (x, z). */
const cbox = (g: G, x: number, z: number, w: number, d: number, y0: number, h: number, m: THREE.Material) => box(g, x - w / 2, z - d / 2, w, d, y0, h, m);
function cyl(g: G, x: number, z: number, rTop: number, rBot: number, y0: number, h: number, m: THREE.Material, seg = 24) {
  const o = new THREE.Mesh(new THREE.CylinderGeometry(rTop, rBot, h, seg), m); o.position.set(x, y0 + h / 2, z); g.add(o); return o;
}
/** A leg / post from (x, z) at y0 up h. */
const post = (g: G, x: number, z: number, y0: number, h: number, r = 0.08, m: THREE.Material = DARK()) => cyl(g, x, z, r, r, y0, h, m, 8);
/** A bar between two points. */
function bar(g: G, a: THREE.Vector3, b: THREE.Vector3, r: number, m: THREE.Material) {
  const L = a.distanceTo(b), o = new THREE.Mesh(new THREE.CylinderGeometry(r, r, L, 8), m);
  o.position.copy(a.clone().add(b).multiplyScalar(0.5)); o.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), b.clone().sub(a).normalize()); g.add(o); return o;
}
const V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
/** A gable roof over x0..x0+w, z0..z0+d, ridge running along x, eaves at y0, `rise` high, `over` overhang. */
function gable(g: G, x0: number, z0: number, w: number, d: number, y0: number, rise: number, over: number, m: THREE.Material) {
  const sh = new THREE.Shape([new THREE.Vector2(-d / 2 - over, 0), new THREE.Vector2(d / 2 + over, 0), new THREE.Vector2(0, rise + over * (rise / (d / 2)))]);
  const geo = new THREE.ExtrudeGeometry(sh, { depth: w + over * 2, bevelEnabled: false });
  const o = new THREE.Mesh(geo, m); o.rotation.y = Math.PI / 2; o.position.set(x0 - over, y0 - over * (rise / (d / 2)), z0 + d / 2); g.add(o); return o;
}
/** A chair at (x, z) facing `face` (radians, the way the person looks, 0 = toward -z), seat `s` wide. */
function chair(g: G, x: number, z: number, face: number, s = 1.6, seat: THREE.Material = CUSHION(), frame: THREE.Material = DARK(), slant = 0) {
  const c = new THREE.Group(); c.position.set(x, 0, z); c.rotation.y = -face; g.add(c);
  const h = s * 0.55 * (2 / 1.6) * 0.75;
  for (const [lx, lz] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) post(c, (lx * s) / 2.4, (lz * s) / 2.4, 0, h, 0.05, frame);
  cbox(c, 0, 0, s, s, h, 0.25, seat);
  const back = cbox(c, 0, s / 2 - 0.1, s, 0.2, h, s * 1.1, seat);
  if (slant) { back.rotation.x = slant; back.position.z += Math.sin(slant) * s * 0.5; }
  return c;
}
/** A chaise lounger in x0..x0+2.3, z0..z0+6.5, its back up at the z0 end. */
function lounger(g: G, x0: number, z0: number) {
  const w = 2.3;
  for (const [x, z] of [[x0 + 0.15, z0 + 0.3], [x0 + w - 0.15, z0 + 0.3], [x0 + 0.15, z0 + 6.2], [x0 + w - 0.15, z0 + 6.2]]) post(g, x, z, 0, 1, 0.06, WHITE());
  box(g, x0, z0 + 2, w, 4.5, 1, 0.35, CUSHION());
  const back = cbox(g, x0 + w / 2, z0 + 1.1, w, 2.2, 1.1, 0.35, CUSHION()); back.rotation.x = 0.75; back.position.y += 0.75;
}
/** A wheel at (x, z) on a vehicle's side, radius r. */
function wheel(g: G, x: number, z: number, r: number, w = 0.7) {
  const o = new THREE.Mesh(new THREE.CylinderGeometry(r, r, w, 20), TIRE()); o.rotation.z = Math.PI / 2; o.position.set(x, r, z); g.add(o);
  const hub = new THREE.Mesh(new THREE.CylinderGeometry(r * 0.5, r * 0.5, w + 0.04, 14), STEEL()); hub.rotation.z = Math.PI / 2; hub.position.set(x, r, z); g.add(hub);
}
/** A shape (in the x-z plane) raised from y0 to y0 + h. */
function prism(g: G, pts: [number, number][], y0: number, h: number, m: THREE.Material) {
  const sh = new THREE.Shape(pts.map(([x, z]) => new THREE.Vector2(x, -z)));
  const o = new THREE.Mesh(new THREE.ExtrudeGeometry(sh, { depth: h, bevelEnabled: false }), m); o.rotation.x = -Math.PI / 2; o.position.y = y0; g.add(o); return o;
}
const rounded = (x0: number, z0: number, w: number, d: number, r: number): [number, number][] => {
  const out: [number, number][] = [], arc = (cx: number, cz: number, a0: number) => { for (let i = 0; i <= 6; i++) { const t = a0 + (i / 6) * (Math.PI / 2); out.push([cx + r * Math.cos(t), cz + r * Math.sin(t)]); } };
  arc(x0 + w - r, z0 + r, -Math.PI / 2); arc(x0 + w - r, z0 + d - r, 0); arc(x0 + r, z0 + d - r, Math.PI / 2); arc(x0 + r, z0 + r, Math.PI);
  return out;
};
function flame(g: G, x: number, z: number, y: number, s: number) {
  for (const [dx, dz, k] of [[0, 0, 1], [0.25, 0.1, 0.7], [-0.2, -0.15, 0.75]]) { const c = new THREE.Mesh(new THREE.ConeGeometry(0.22 * s * k, 0.9 * s * k, 8), FLAME()); c.position.set(x + dx * s, y + 0.45 * s * k, z + dz * s); g.add(c); }
}
/** A car-style body: rounded footprint w × L (front at z0), body from y0 up h. */
function vehicle(g: G, x0: number, z0: number, w: number, L: number, paint: THREE.Material, opts: { r: number; body: number; cab: [number, number]; cabH: number; bed?: [number, number] }) {
  const y0 = opts.r * 0.9;
  prism(g, rounded(x0, z0, w, L, Math.min(1.2, w / 4)), y0, opts.body, paint);
  const [c0, c1] = opts.cab;
  // cabin: glass all round with a painted roof
  box(g, x0 + 0.35, z0 + c0, w - 0.7, c1 - c0, y0 + opts.body, opts.cabH * 0.8, GLASS());
  box(g, x0 + 0.3, z0 + c0 + 0.2, w - 0.6, c1 - c0 - 0.4, y0 + opts.body + opts.cabH * 0.8, opts.cabH * 0.2, paint);
  if (opts.bed) { const [b0, b1] = opts.bed; box(g, x0 + 0.35, z0 + b0, w - 0.7, b1 - b0, y0 + opts.body - 0.05, 0.1, DARK()); }
  for (const zz of [z0 + L * 0.18, z0 + L * 0.8]) { wheel(g, x0 + 0.25, zz, opts.r); wheel(g, x0 + w - 0.25, zz, opts.r); }
  // headlights at the front
  for (const xx of [x0 + 0.9, x0 + w - 0.9]) cbox(g, xx, z0 + 0.12, 0.9, 0.2, y0 + opts.body * 0.55, 0.3, M("#fff7d6", 0.3, 0, { emissive: new THREE.Color("#fff1b0"), emissiveIntensity: 0.6 }));
}

const BUILD: Record<string, (g: G) => void> = {
  table4: (g) => {
    cyl(g, 0, 0, 1.8, 1.8, 2.4, 0.12, WHITE(), 32); post(g, 0, 0, 0, 2.4, 0.15); cyl(g, 0, 0, 0.8, 0.8, 0, 0.1, DARK());
    for (let i = 0; i < 4; i++) { const t = (i / 4) * Math.PI * 2; chair(g, 2.9 * Math.sin(t), -2.9 * Math.cos(t), t + Math.PI); }
  },
  table6: (g) => {
    box(g, -3.5, -1.6, 7, 3.2, 2.35, 0.15, TEAK());
    for (const [x, z] of [[-3.2, -1.3], [3.2, -1.3], [3.2, 1.3], [-3.2, 1.3]]) cbox(g, x, z, 0.25, 0.25, 0, 2.35, TEAK());
    for (const x of [-2.3, 0, 2.3]) { chair(g, x, -2.8, Math.PI, 1.6, CUSHION(), TEAK()); chair(g, x, 2.8, 0, 1.6, CUSHION(), TEAK()); }
  },
  bistro: (g) => {
    cyl(g, 0, 0, 1.2, 1.2, 2.4, 0.1, DARK(), 28); post(g, 0, 0, 0, 2.4, 0.1);
    chair(g, 0, -2.1, Math.PI, 1.4, DARK()); chair(g, 0, 2.1, 0, 1.4, DARK());
  },
  sectional: (g) => {
    const base = CUSHION2();
    prism(g, [[0, 0], [9, 0], [9, 3], [3, 3], [3, 9], [0, 9]], 0, 1.5, base);
    box(g, 0, 0, 9, 0.8, 1.5, 1.3, base); box(g, 0, 0, 0.8, 9, 1.5, 1.3, base);
    for (let i = 0; i < 3; i++) box(g, 0.85 + i * 2.7, 0.85, 2.6, 2.1, 1.5, 0.35, CUSHION());
    for (let i = 0; i < 2; i++) box(g, 0.85, 3.05 + i * 2.95, 2.1, 2.85, 1.5, 0.35, CUSHION());
    box(g, 4.5, 4.5, 3.5, 2.2, 0, 1.4, TEAK());
  },
  sofa: (g) => {
    const base = CUSHION2();
    box(g, 0, 0, 7, 3, 0, 1.5, base); box(g, 0, 0, 7, 0.8, 1.5, 1.3, base); box(g, 0, 0.8, 0.5, 2.2, 1.5, 0.7, base); box(g, 6.5, 0.8, 0.5, 2.2, 1.5, 0.7, base);
    box(g, 0.55, 0.85, 2.9, 2.1, 1.5, 0.35, CUSHION()); box(g, 3.55, 0.85, 2.9, 2.1, 1.5, 0.35, CUSHION());
    box(g, 2, 4.2, 3, 1.8, 0, 1.4, TEAK());
    for (const x0 of [-0.5, 4.9]) {
      box(g, x0, 7, 2.6, 2.6, 0, 1.5, base); box(g, x0, 8.9, 2.6, 0.7, 1.5, 1.3, base);
      box(g, x0 + 0.1, 7.1, 2.4, 1.8, 1.5, 0.35, CUSHION());
    }
  },
  lounger: (g) => lounger(g, 0, 0),
  loungers: (g) => { lounger(g, 0, 0); lounger(g, 4.5, 0); cyl(g, 3.4, 1.2, 0.7, 0.7, 1.5, 0.1, WHITE()); post(g, 3.4, 1.2, 0, 1.5, 0.08, WHITE()); },
  adirondack: (g) => {
    cyl(g, 0, 0, 1.6, 1.2, 0, 1.4, STONE(), 28); cyl(g, 0, 0, 1.3, 1.3, 1.4, 0.04, M("#1c1917")); flame(g, 0, 0, 1.4, 1.4);
    for (let i = 0; i < 4; i++) { const t = (i / 4) * Math.PI * 2; chair(g, 4 * Math.sin(t), -4 * Math.cos(t), t + Math.PI, 2.4, WOOD(), WOOD(), -0.35); }
  },
  bench: (g) => { box(g, 0, 0, 5, 1.6, 1.4, 0.2, TEAK()); for (const x of [0.4, 4.6]) cbox(g, x, 0.8, 0.25, 1.4, 0, 1.4, TEAK()); },
  umbrella: (g) => {
    cyl(g, 0, 0, 0.9, 1, 0, 0.35, DARK()); post(g, 0, 0, 0, 8.2, 0.08, WHITE());
    const c = new THREE.Mesh(new THREE.ConeGeometry(4.5, 1.6, 8, 1, true), M("#e9e2d0", 0.9, 0, { side: THREE.DoubleSide })); c.position.y = 7.6; c.rotation.y = Math.PI / 8; g.add(c);
    const top = new THREE.Mesh(new THREE.SphereGeometry(0.15, 8, 6), WHITE()); top.position.y = 8.45; g.add(top);
  },
  hammock: (g) => {
    for (const z of [0.5, 12.5]) { bar(g, V(0.4, 0, z), V(2, 4.2, z), 0.12, WOOD()); bar(g, V(3.6, 0, z), V(2, 4.2, z), 0.12, WOOD()); }
    bar(g, V(2, 0.15, 0.5), V(2, 0.15, 12.5), 0.12, WOOD());
    // the bed sags in the middle
    const n = 10, cloth = M("#c25b3c", 0.95);
    for (let i = 0; i < n; i++) { const z = 2 + (i / n) * 9, t = (i + 0.5) / n, y = 3.6 - 1.6 * Math.sin(t * Math.PI); box(g, 1.2, z, 1.6, 9 / n + 0.02, y, 0.08, cloth); }
    bar(g, V(2, 4.1, 0.5), V(2, 3.6, 2), 0.03, DARK()); bar(g, V(2, 4.1, 12.5), V(2, 3.6, 11), 0.03, DARK());
  },
  grill: (g) => {
    box(g, 1.3, 0, 2.4, 2.2, 0, 3, M("#3a3d42", 0.4, 0.6)); // cart
    for (const x0 of [0, 3.7]) box(g, x0, 0.1, 1.3, 2, 2.9, 0.08, STEEL());
    const lid = new THREE.Mesh(new THREE.CylinderGeometry(1.1, 1.1, 2.4, 20, 1, false, 0, Math.PI), STEEL()); lid.rotation.z = Math.PI / 2; lid.position.set(2.5, 3, 1.1); g.add(lid);
    for (const [x, z] of [[1.5, 0.2], [3.5, 0.2], [1.5, 2], [3.5, 2]]) cyl(g, x, z, 0.18, 0.18, 0, 0.36, TIRE(), 10);
  },
  hottub: (g) => {
    box(g, 0, 0, 7.5, 7.5, 0, 2.9, M("#5c4532"));
    prism(g, rounded(0, 0, 7.5, 7.5, 0.5), 2.9, 0.15, M("#c7c1b6"));
    prism(g, rounded(0.5, 0.5, 6.5, 6.5, 1.5), 3.02, 0.06, WATER());
  },
  firebowl: (g) => { cyl(g, 0, 0, 1.75, 1.1, 0, 1.7, STONE(), 28); cyl(g, 0, 0, 1.4, 1.4, 1.7, 0.04, M("#1c1917")); flame(g, 0, 0, 1.7, 1.2); },
  fountain: (g) => {
    cyl(g, 0, 0, 2.5, 2.6, 0, 1.3, STONE(), 32); cyl(g, 0, 0, 2.25, 2.25, 1.15, 0.12, WATER(), 32);
    cyl(g, 0, 0, 0.3, 0.4, 1.2, 2.2, STONE(), 14); cyl(g, 0, 0, 1.2, 0.5, 3.2, 0.4, STONE(), 24); cyl(g, 0, 0, 1.05, 1.05, 3.55, 0.06, WATER(), 24);
    cyl(g, 0, 0, 0.15, 0.2, 3.6, 1, STONE(), 10); cyl(g, 0, 0, 0.6, 0.25, 4.5, 0.3, STONE(), 18);
  },
  pot: (g) => {
    cyl(g, 0, 0, 1, 0.75, 0, 2, M("#b5643c", 0.9), 24);
    const leaves = M("#4d7c3a", 0.9);
    for (const [x, y, z, r] of [[0, 2.6, 0, 0.9], [0.4, 2.4, 0.3, 0.6], [-0.4, 2.4, -0.2, 0.6]]) { const s = new THREE.Mesh(new THREE.SphereGeometry(r, 12, 8), leaves); s.position.set(x, y, z); g.add(s); }
  },
  trampoline: (g) => {
    for (let i = 0; i < 6; i++) { const t = (i / 6) * Math.PI * 2; post(g, 6.9 * Math.sin(t), -6.9 * Math.cos(t), 0, 3, 0.1, M("#3d6b3a", 0.5, 0.4)); }
    const ring = new THREE.Mesh(new THREE.TorusGeometry(7, 0.12, 8, 48), STEEL()); ring.rotation.x = Math.PI / 2; ring.position.y = 3; g.add(ring);
    const pad = new THREE.Mesh(new THREE.RingGeometry(5.8, 7.1, 48), M("#2f6db5", 0.9, 0, { side: THREE.DoubleSide })); pad.rotation.x = -Math.PI / 2; pad.position.y = 3.08; g.add(pad);
    const matt = new THREE.Mesh(new THREE.CircleGeometry(5.8, 48), M("#1b1b1b", 0.95)); matt.rotation.x = -Math.PI / 2; matt.position.y = 3.02; g.add(matt);
    for (let i = 0; i < 8; i++) { const t = (i / 8) * Math.PI * 2; post(g, 6.8 * Math.sin(t), -6.8 * Math.cos(t), 3, 5.5, 0.06, M("#2f6db5", 0.5)); }
    const net = new THREE.Mesh(new THREE.CylinderGeometry(6.8, 6.8, 5.3, 40, 1, true), M("#111111", 1, 0, { transparent: true, opacity: 0.18, side: THREE.DoubleSide }));
    net.position.y = 3.1 + 2.65; g.add(net);
  },
  playset: (g) => {
    const wood = WOOD();
    for (const [x, z] of [[0.2, 0.2], [5.8, 0.2], [5.8, 5.8], [0.2, 5.8]]) cbox(g, x, z, 0.35, 0.35, 0, 9, wood);
    box(g, 0, 0, 6, 6, 5, 0.25, wood);
    for (const z of [0.1, 5.9]) cbox(g, 3, z, 6, 0.15, 5.25, 1.5, wood);
    const roof = new THREE.Mesh(new THREE.ConeGeometry(4.6, 2.5, 4), M("#4f7a3f")); roof.rotation.y = Math.PI / 4; roof.position.set(3, 10.2, 3); g.add(roof);
    const slide = new THREE.Mesh(new THREE.BoxGeometry(Math.hypot(8, 5), 0.15, 2), M("#2f8a4a", 0.5)); slide.position.set(10, 2.5, 3); slide.rotation.z = -Math.atan2(5, 8); g.add(slide);
    // swing beam with A-frame legs and two swings
    bar(g, V(-10, 8, 1.25), V(0, 8, 1.25), 0.2, wood);
    for (const dz of [-2.5, 2.5]) bar(g, V(-10, 8, 1.25), V(-10, 0, 1.25 + dz), 0.17, wood);
    for (const sx of [-8.2, -4.2]) { bar(g, V(sx - 0.6, 8, 1.25), V(sx - 0.6, 1.8, 1.25), 0.03, DARK()); bar(g, V(sx + 0.6, 8, 1.25), V(sx + 0.6, 1.8, 1.25), 0.03, DARK()); cbox(g, sx, 1.25, 1.6, 0.6, 1.7, 0.12, M("#2f6db5", 0.6)); }
  },
  shed: (g) => {
    box(g, 0, 0, 10, 8, 0, 7, M("#d8ccb4")); gable(g, 0, 0, 10, 8, 7, 2.5, 0.6, M("#6f665e"));
    box(g, 3.5, 7.98, 3, 0.1, 0, 6, M("#b29d7d")); box(g, 4.95, 8.0, 0.1, 0.12, 0, 6, M("#8a7658"));
    box(g, 7.6, 7.98, 1.6, 0.1, 3.6, 1.4, GLASS());
  },
  doghouse: (g) => { box(g, 0, 0, 3.5, 3, 0, 2.4, M("#b9895a")); gable(g, 0, 0, 3.5, 3, 2.4, 1.2, 0.25, M("#7a3e2b")); box(g, 1.15, 2.98, 1.2, 0.05, 0, 1.6, M("#1c1917")); },
  ac: (g) => {
    box(g, 0, 0, 3, 3, 0, 2.8, M("#c9ccd0", 0.6, 0.3)); box(g, -0.15, -0.15, 3.3, 3.3, 0, 0.25, M("#9a9a95"));
    cyl(g, 1.5, 1.5, 1.15, 1.15, 2.8, 0.05, DARK(), 28);
    for (let i = 0; i < 3; i++) { const b = cbox(g, 1.5, 1.5, 2.1, 0.25, 2.86, 0.04, STEEL()); b.rotation.y = (i / 3) * Math.PI; }
  },
  poolequip: (g) => {
    box(g, 0, 0, 8, 4, 0, 0.3, M("#c4bdb1"));
    cyl(g, 1.5, 2, 1, 1, 0.3, 2.8, M("#e6e3dc", 0.5), 24); cyl(g, 1.5, 2, 1, 0.2, 3.1, 0.6, M("#e6e3dc", 0.5), 24);
    cyl(g, 4, 2, 0.7, 0.7, 0.3, 1.2, M("#2f5f9a", 0.5, 0.3), 20); cyl(g, 4, 2, 0.45, 0.45, 1.5, 0.8, M("#2f5f9a", 0.5, 0.3), 16);
    box(g, 5.7, 0.8, 1.6, 2.4, 0.3, 3.2, M("#d5d6d8", 0.5, 0.3));
    bar(g, V(1.5, 1.2, 2), V(4, 1.2, 2), 0.12, WHITE()); bar(g, V(4, 1.2, 2), V(5.7, 1.2, 2), 0.12, WHITE());
  },
  trash: (g) => {
    for (const [x0, col, lid] of [[0, "#2f6b3a", "#244f2c"], [2.6, "#2b2f36", "#1f6fb5"]] as const) {
      box(g, x0, 0, 2.2, 2.6, 0.35, 3.3, M(col, 0.6)); box(g, x0 - 0.05, -0.05, 2.3, 2.7, 3.65, 0.18, M(lid, 0.6));
      for (const z of [0.3, 2.3]) wheel(g, x0 + 1.1, z, 0.35, 2.2);
    }
  },
  hoop: (g) => {
    box(g, 0, 0, 4, 1.2, 0, 1.6, M("#3a3d42", 0.6)); cyl(g, 2, 0.6, 0.18, 0.2, 1.6, 8, DARK(), 12);
    bar(g, V(2, 9.4, 0.6), V(2, 9.6, 2.9), 0.12, DARK());
    box(g, -1, 2.9, 6, 0.15, 8.6, 3.5, M("#f5f5f5", 0.3, 0, { transparent: true, opacity: 0.85 })); box(g, 1.1, 3.06, 1.8, 0.02, 9.6, 1.2, M("#d23b2a"));
    const rim = new THREE.Mesh(new THREE.TorusGeometry(0.75, 0.05, 8, 24), M("#e0501f", 0.4, 0.5)); rim.rotation.x = Math.PI / 2; rim.position.set(2, 10, 3.9); g.add(rim);
  },
  gate: (g) => {
    for (const x of [-0.25, 4.25]) cbox(g, x, 0, 0.45, 0.45, 0, 5.4, M("#3d3a36", 0.5, 0.4));
    box(g, 0, -0.05, 4, 0.1, 0.4, 0.15, DARK()); box(g, 0, -0.05, 4, 0.1, 4.6, 0.15, DARK());
    for (let i = 0; i < 9; i++) box(g, 0.1 + i * 0.47, -0.04, 0.28, 0.08, 0.4, 4.35, M("#8b6b4a"));
  },
  car: (g) => vehicle(g, 0, 0, 6, 15, M("#3b5b8a", 0.35, 0.5), { r: 1.05, body: 2.2, cab: [3.8, 11.6], cabH: 1.7 }),
  truck: (g) => vehicle(g, 0, 0, 6.8, 19, M("#b4b8bd", 0.35, 0.55), { r: 1.35, body: 2.6, cab: [3.5, 9.2], cabH: 2.1, bed: [9.5, 18.5] }),
  golfcart: (g) => {
    const paint = M("#f2f0ea", 0.4, 0.2);
    prism(g, rounded(0, 0, 4, 8, 0.8), 0.6, 1.4, paint);
    box(g, 0.3, 3.4, 3.4, 1.7, 2, 0.5, CUSHION2()); box(g, 0.3, 5, 3.4, 0.4, 2, 1.8, CUSHION2());
    for (const [x, z] of [[0.3, 2.2], [3.7, 2.2], [0.3, 7.4], [3.7, 7.4]]) post(g, x, z, 2, 4.2, 0.06, DARK());
    box(g, -0.1, 1.9, 4.2, 6, 6.2, 0.2, M("#2b2f36", 0.6));
    for (const z of [1.4, 6.6]) { wheel(g, 0.15, z, 0.6, 0.5); wheel(g, 3.85, z, 0.6, 0.5); }
  },
  rv: (g) => {
    const body = M("#f3f1ec", 0.5, 0.1);
    box(g, 0, 0, 8, 30, 1.6, 9, body); box(g, -0.02, 6, 8.04, 24, 4, 0.7, M("#5a6e86", 0.5));
    box(g, 0.3, 0.15, 7.4, 0.1, 5.5, 3, GLASS());
    for (const z of [10, 16, 22]) { box(g, -0.03, z, 0.06, 3, 6.4, 2.2, GLASS()); box(g, 7.97, z, 0.06, 3, 6.4, 2.2, GLASS()); }
    box(g, 1, 8, 6, 8, 10.6, 0.8, WHITE());
    for (const z of [5, 22, 25]) { wheel(g, 0.3, z, 1.5); wheel(g, 7.7, z, 1.5); }
  },
  column: (g) => { box(g, 0, 0, 1.5, 1.5, 0, 9, M("#e4dccd")); box(g, -0.15, -0.15, 1.8, 1.8, 0, 0.6, M("#d3c9b6")); box(g, -0.2, -0.2, 1.9, 1.9, 9, 0.4, M("#d3c9b6")); },
};

/** The 3D model of a library object ("lib:<key>"), its drawn middle at (0, 0); null when it has none (drawn from its parts). */
export function libObjectModel(id: string): THREE.Group | null {
  const fn = BUILD[id.replace(/^lib:/, "")], off = LIB_OBJECT_OFF.get(id);
  if (!fn || !off) return null;
  const inner = new THREE.Group(); fn(inner); inner.position.set(-off[0], 0, -off[1]);
  const g = new THREE.Group(); g.add(inner);
  g.traverse((c) => { if ((c as THREE.Mesh).isMesh) { c.castShadow = true; c.receiveShadow = true; } });
  return g;
}
export const LIB_MODEL_KEYS = Object.keys(BUILD);
