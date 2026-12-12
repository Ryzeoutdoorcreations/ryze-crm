"use client";
import { forwardRef, useEffect, useImperativeHandle, useRef } from "react";
import * as THREE from "three";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";
import { NONE, PREVIEW_SIZE, lightKind, postLayout, privacyLayout, sideWall, type PergolaDesign } from "@/lib/pergola-design";

/** Colors (hex) for the parts, already looked up from the Settings lists. */
export type Palette = { post: string; rafter: string; cover: string; ceiling: string };
export type ViewName = "corner" | "front" | "under" | "top";
export type Pergola3DHandle = { snapshot: () => string | null; setView: (v: ViewName) => void };

/*
 * Units are feet. X runs across the width (left to right seen from the front), Z across the depth (front = +Z),
 * Y is up. Posts make the footprint; beams sit on the posts; rafters sit on the beams with a 1 ft overhang; the top
 * (lattice slats or a solid panel) sits on the rafters. "Attached" swaps the back posts and beam for a ledger on a house wall.
 */
const POST = 0.5, BEAM_H = 0.83, BEAM_W = 0.42, RAFTER_W = 0.17, RAFTER_H = 0.5, RAFTER_GAP = 2, OVER = 1;
const SLAT = 0.17, SLAT_GAP = 0.42;

function mat(hex: string, extra: THREE.MeshStandardMaterialParameters = {}) {
  return new THREE.MeshStandardMaterial({ color: new THREE.Color(hex), roughness: 0.55, metalness: 0.08, ...extra });
}

function box(w: number, h: number, d: number, m: THREE.Material | THREE.Material[], x: number, y: number, z: number) {
  const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m);
  mesh.position.set(x, y, z); mesh.castShadow = true; mesh.receiveShadow = true;
  return mesh;
}

/** Many identical boxes as one draw call. */
function boxes(w: number, h: number, d: number, m: THREE.Material, at: [number, number, number][]) {
  const inst = new THREE.InstancedMesh(new THREE.BoxGeometry(w, h, d), m, at.length);
  const o = new THREE.Object3D();
  at.forEach(([x, y, z], i) => { o.position.set(x, y, z); o.updateMatrix(); inst.setMatrixAt(i, o.matrix); });
  inst.castShadow = true; inst.receiveShadow = true;
  return inst;
}

export function dims(d: PergolaDesign) {
  return { W: d.width ?? PREVIEW_SIZE.width, D: d.depth ?? PREVIEW_SIZE.depth, H: d.height ?? PREVIEW_SIZE.height };
}

/** The pergola as a group (feet, centered on the roof, front = +Z). Also used by the site drawing's 3D yard. */
export function buildPergola(d: PergolaDesign, pal: Palette) {
  const g = new THREE.Group();
  const { W, D, H } = dims(d);
  const attached = d.mount === "attached";
  const postM = mat(pal.post), rafterM = mat(pal.rafter);
  const beamTop = H + BEAM_H;
  // Width and depth are the roof's outside size. Beams run 1 ft in from the front and back edges (attached: the back is the wall).
  const back = -D / 2;
  const rows = attached ? [D / 2 - OVER] : [D / 2 - OVER, -D / 2 + OVER];

  // Posts: wherever the rep put them along each beam (always at least 1 ft in from the ends).
  for (const p of postLayout(d)) {
    const x = -W / 2 + p.x, z = p.row === "f" ? rows[0] : rows[1];
    g.add(box(POST, H, POST, postM, x, H / 2, z));
    g.add(box(POST + 0.25, 0.25, POST + 0.25, postM, x, 0.125, z)); // base plate
  }
  for (const z of rows) g.add(box(W, BEAM_H, BEAM_W, postM, 0, H + BEAM_H / 2, z));

  // Attached: house wall with a ledger the rafters hang from. An L corner adds a side wall with its own ledger, which also
  // holds that end of the front beam.
  if (attached) {
    const wallH = Math.max(beamTop + 3, 11);
    const stucco = mat("#e7dfd2", { roughness: 0.95, metalness: 0 });
    const side = sideWall(d);
    const sideX = side === "left" ? -W / 2 : side === "right" ? W / 2 : 0;
    // Back wall: centered for a straight wall; for a corner it starts at the side wall and runs out past the open side.
    const backLen = side ? W + 8 : W + 10;
    const backX = side === "left" ? -W / 2 - 0.6 + backLen / 2 : side === "right" ? W / 2 + 0.6 - backLen / 2 : 0;
    const wall = box(backLen, wallH, 0.6, stucco, backX, wallH / 2, back - 0.3);
    wall.castShadow = false; wall.name = "house"; g.add(wall);
    g.add(box(W, BEAM_H, 0.25, postM, 0, H + BEAM_H / 2, back + 0.125));
    // a sliding door so it reads as a house
    const door = box(Math.min(8, W * 0.5), 7, 0.1, mat("#9fb3c4", { roughness: 0.2, metalness: 0.4 }), side ? -sideX * 0.15 : 0, 3.5, back + 0.02);
    door.name = "house"; g.add(door); // the house parts are left out of "View in your yard" (src/lib/ar-view.ts)
    if (side) {
      const sideLen = D + 8, dir = side === "left" ? -1 : 1;
      const sw = box(0.6, wallH, sideLen, stucco, sideX + dir * 0.3, wallH / 2, back - 0.6 + sideLen / 2);
      sw.castShadow = false; sw.name = "house"; g.add(sw);
      g.add(box(0.25, BEAM_H, D, postM, sideX - dir * 0.125, H + BEAM_H / 2, 0)); // side ledger
      const win = box(0.1, 4, 3.5, mat("#9fb3c4", { roughness: 0.2, metalness: 0.4 }), sideX - dir * 0.02, 5, D * 0.1); // a window
      win.name = "house"; g.add(win);
    }
  }

  // Rafters run front to back the full depth, every 2 ft across the width.
  const rafterLen = D, rafterZ = 0;
  const rx: number[] = [];
  const span = W - RAFTER_W;
  const rn = Math.max(2, Math.round(span / RAFTER_GAP) + 1);
  for (let i = 0; i < rn; i++) rx.push(-span / 2 + (i * span) / (rn - 1));
  // Solid tops (how Ryze builds them, David 2026-12-03): the roof panel spans the beams on its own, so rafters run only
  // along the two sides; lattice tops keep a rafter every 2 ft.
  if (d.top === "solid") rx.splice(1, rx.length - 2);
  const rafterY = beamTop + RAFTER_H / 2;
  g.add(boxes(RAFTER_W, RAFTER_H, rafterLen, rafterM, rx.map((x) => [x, rafterY, rafterZ])));
  const topOfRafters = beamTop + RAFTER_H;

  if (d.top === "solid") {
    // Roof panel: the top cover color on top, the ceiling color underneath.
    const roofTop = mat(pal.cover), under = mat(pal.ceiling, { roughness: 0.7 });
    g.add(box(W + 0.2, 0.22, rafterLen + 0.2, [roofTop, roofTop, roofTop, under, roofTop, roofTop], 0, topOfRafters + 0.11, rafterZ));
    // the panel's ribbed underside (ribs run front to back, about every foot)
    const ribs: [number, number, number][] = [];
    for (let x = -W / 2 + 0.5; x < W / 2 - 0.3; x += 1) ribs.push([x, topOfRafters - 0.04, rafterZ]);
    g.add(boxes(0.12, 0.08, rafterLen, under, ribs));
  } else {
    // Lattice: slats across the rafters (shows see-through until a top is chosen).
    const sn = Math.floor(rafterLen / SLAT_GAP);
    const at: [number, number, number][] = [];
    for (let i = 0; i <= sn; i++) at.push([0, topOfRafters + SLAT / 2, rafterZ - rafterLen / 2 + SLAT / 2 + (i * (rafterLen - SLAT)) / sn]);
    g.add(boxes(W, SLAT, SLAT, d.top === "lattice" ? rafterM : mat(pal.rafter, { transparent: true, opacity: 0.35 }), at));
  }

  // Privacy walls: 2×6 boards (5½″ × 1½″) run left to right from post to post, hanging from the beam down.
  const walls = privacyLayout(d);
  if (walls.length) {
    const BW = 5.5 / 12, BT = 1.5 / 12, OC = 0.5; // board width, thickness, spacing
    const at: THREE.Matrix4[] = [];
    const o = new THREE.Object3D();
    /** One panel: u runs along the wall from `start`, v up from the bottom; `dir` = which way u goes in the world. */
    const panel = (L: number, drop: number, place: (u: number, v: number) => THREE.Vector3, yaw: number) => {
      if (L < 0.4) return;
      // Boards stacked from the top down, 6″ on center (½″ gaps), until the wall reaches its drop.
      const h = Math.min(drop, H - 0.25), n = Math.max(1, Math.round(h / OC));
      for (let i = 0; i < n; i++) {
        o.position.copy(place(L / 2, H - BW / 2 - i * OC)); o.rotation.set(0, yaw, 0); o.scale.set(L, BW, BT); o.updateMatrix(); at.push(o.matrix.clone());
      }
    };
    const front = postLayout(d).filter((p) => p.row === "f").map((p) => -W / 2 + p.x), backP = postLayout(d).filter((p) => p.row === "b").map((p) => -W / 2 + p.x);
    const zFront = rows[0], zBack = attached ? back + 0.25 : rows[1];
    for (const w of walls) {
      if (w.side === "front" || w.side === "back") {
        const xs = w.side === "front" ? front : backP, z = w.side === "front" ? zFront : rows[1];
        for (let i = 1; i < xs.length; i++) { const a = xs[i - 1] + POST / 2, L = xs[i] - POST / 2 - a; panel(L, w.drop, (u, v) => new THREE.Vector3(a + u, v, z), 0); }
      } else {
        // Sides run from the front corner post back to the back corner post (or the house wall).
        const left = w.side === "left";
        const xF = front.length ? (left ? front[0] : front[front.length - 1]) : left ? -W / 2 + 1 : W / 2 - 1;
        const a = zFront - POST / 2, end = attached ? zBack : zBack + POST / 2, L = a - end;
        panel(L, w.drop, (u, v) => new THREE.Vector3(xF, v, a - u), Math.PI / 2);
      }
    }
    if (at.length) {
      const inst = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), rafterM, at.length);
      at.forEach((m, i) => inst.setMatrixAt(i, m)); inst.castShadow = true; inst.receiveShadow = true; g.add(inst);
    }
  }

  // Spots are 0..1 across the roof; front (y = 0) is +Z.
  const spot = (s: { x: number; y: number }) => new THREE.Vector3(-W / 2 + s.x * W, 0, D / 2 - s.y * D);
  const ceilingY = beamTop; // underside of the rafters

  // Fans
  if (d.fan && d.fan !== NONE) {
    const dark = mat("#2f2d2b", { roughness: 0.5 }), blade = mat("#4a3b2d", { roughness: 0.7 });
    const big = /60/.test(d.fan) ? 1.15 : 1;
    for (const s of d.fans) {
      const p = spot(s);
      const fan = new THREE.Group();
      fan.position.set(p.x, ceilingY, p.z);
      const rod = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 0.9, 8), dark); rod.position.y = -0.45; fan.add(rod);
      const motor = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.32, 0.38, 20), dark); motor.position.y = -1.05; motor.castShadow = true; fan.add(motor);
      const blades = new THREE.Group(); blades.position.y = -1.05; blades.name = "blades";
      for (let i = 0; i < 5; i++) {
        const b = new THREE.Mesh(new THREE.BoxGeometry(1.95 * big, 0.04, 0.42), blade);
        b.position.x = 1.15 * big; b.castShadow = true;
        const arm = new THREE.Group(); arm.rotation.y = (i * Math.PI * 2) / 5; arm.add(b); blades.add(arm);
      }
      fan.add(blades);
      if (/light/i.test(d.fan)) { const bowl = new THREE.Mesh(new THREE.SphereGeometry(0.28, 16, 8, 0, Math.PI * 2, Math.PI / 2, Math.PI / 2), mat("#fff3d6", { emissive: new THREE.Color("#ffd98a"), emissiveIntensity: 1.2 })); bowl.position.y = -1.24; fan.add(bowl); }
      g.add(fan);
    }
  }

  // Lights
  const kind = lightKind(d.light);
  const glow = mat("#fff6dc", { emissive: new THREE.Color("#ffd27a"), emissiveIntensity: 2.2, roughness: 0.3 });
  if (kind === "puck") {
    for (const s of d.lights) {
      const p = spot(s);
      const puck = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.22, 0.08, 20), glow);
      puck.position.set(p.x, ceilingY - 0.04, p.z); g.add(puck);
      const pool = new THREE.Mesh(new THREE.CircleGeometry(1.6, 28), new THREE.MeshBasicMaterial({ color: "#ffd98a", transparent: true, opacity: 0.18, depthWrite: false }));
      pool.rotation.x = -Math.PI / 2; pool.position.set(p.x, 0.03, p.z); g.add(pool);
    }
  } else if (kind === "strip") {
    for (const z of attached ? [rows[0], back + 0.3] : rows) g.add(box(W - 0.2, 0.06, 0.12, glow, 0, H - 0.03, z + (z > 0 ? -BEAM_W / 2 + 0.06 : BEAM_W / 2 - 0.06)));
  } else if (kind === "string") {
    const bulb = new THREE.SphereGeometry(0.09, 10, 8);
    const strands = Math.max(2, Math.round(D / 5));
    for (let k = 0; k < strands; k++) {
      const z = rows[0] - ((k + 0.5) * (rows[0] - (attached ? back : rows[1]))) / strands;
      const pts: THREE.Vector3[] = [];
      for (let i = 0; i <= 24; i++) { const t = i / 24; pts.push(new THREE.Vector3(-W / 2 + 0.5 + t * (W - 1), ceilingY - 0.2 - Math.sin(t * Math.PI) * 0.9, z)); }
      g.add(new THREE.Line(new THREE.BufferGeometry().setFromPoints(pts), new THREE.LineBasicMaterial({ color: "#222" })));
      pts.filter((_, i) => i % 2 === 0).forEach((p) => { const m = new THREE.Mesh(bulb, glow); m.position.copy(p).add(new THREE.Vector3(0, -0.1, 0)); g.add(m); });
    }
  }
  return g;
}

function disposeTree(o: THREE.Object3D) {
  o.traverse((c) => {
    const m = c as THREE.Mesh;
    m.geometry?.dispose();
    const mm = m.material as THREE.Material | THREE.Material[] | undefined;
    (Array.isArray(mm) ? mm : mm ? [mm] : []).forEach((x) => x.dispose());
  });
}

function viewFor(v: ViewName, d: PergolaDesign) {
  const { W, D, H } = dims(d);
  const r = Math.max(W, D);
  const target = new THREE.Vector3(0, H * 0.55, 0);
  const pos = v === "front" ? new THREE.Vector3(0, H * 0.8, D / 2 + r * 1.6 + 10)
    : v === "under" ? new THREE.Vector3(W * 0.32, 5.2, D * 0.38)
    : v === "top" ? new THREE.Vector3(0.01, r * 2.1 + 12, 0.01)
    : new THREE.Vector3(W / 2 + r * 0.95 + 6, H + r * 0.32 + 2, D / 2 + r * 1.1 + 8);
  // A house wall on the right would block the usual front-right view, so look from the front-left instead.
  if (sideWall(d) === "right") pos.x = -pos.x;
  if (v === "under") target.set(-W * 0.12, H + 0.4, -D * 0.3);
  if (v === "top") target.set(0, 0, 0);
  return { pos, target };
}

/**
 * The live 3D pergola. One finger turns it, two fingers zoom/pan. `autoSpin` slowly turns it until someone touches it.
 */
export const Pergola3D = forwardRef<Pergola3DHandle, { design: PergolaDesign; palette: Palette; className?: string; autoSpin?: boolean }>(
  function Pergola3D({ design, palette, className, autoSpin = false }, ref) {
    const host = useRef<HTMLDivElement>(null);
    const st = useRef<{ renderer: THREE.WebGLRenderer; scene: THREE.Scene; camera: THREE.PerspectiveCamera; controls: OrbitControls; model: THREE.Group | null; ground: THREE.Mesh; sun: THREE.DirectionalLight } | null>(null);
    const latest = useRef(design);
    latest.current = design;

    useImperativeHandle(ref, () => ({
      setView(v) {
        const s = st.current; if (!s) return;
        const { pos, target } = viewFor(v, latest.current);
        s.camera.position.copy(pos); s.controls.target.copy(target); s.controls.autoRotate = false; s.controls.update();
      },
      snapshot() {
        const s = st.current; if (!s) return null;
        const { renderer, camera, controls, scene } = s;
        const keep = { pos: camera.position.clone(), target: controls.target.clone(), aspect: camera.aspect, size: renderer.getSize(new THREE.Vector2()), ratio: renderer.getPixelRatio() };
        const { pos: far, target } = viewFor("corner", latest.current);
        const pos = target.clone().add(far.clone().sub(target).multiplyScalar(0.72)); // a little closer than the live view
        // A solid top hides the ceiling, fans and lights from above, so its picture is taken from lower down, looking in.
        if (latest.current.top === "solid") { const { H } = dims(latest.current); pos.y = H * 0.72; target.y = H * 0.72; }
        renderer.setPixelRatio(1); renderer.setSize(1600, 1000, false);
        camera.aspect = 1.6; camera.position.copy(pos); camera.lookAt(target); camera.updateProjectionMatrix();
        renderer.render(scene, camera);
        const url = renderer.domElement.toDataURL("image/jpeg", 0.86);
        renderer.setPixelRatio(keep.ratio); renderer.setSize(keep.size.x, keep.size.y, false);
        camera.aspect = keep.aspect; camera.position.copy(keep.pos); controls.target.copy(keep.target); camera.updateProjectionMatrix(); controls.update();
        renderer.render(scene, camera);
        return url;
      },
    }), []);

    // Set up once.
    useEffect(() => {
      const el = host.current; if (!el) return;
      const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: false });
      renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
      renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFSoftShadowMap;
      renderer.outputColorSpace = THREE.SRGBColorSpace;
      renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.toneMappingExposure = 1.05;
      renderer.domElement.style.display = "block"; renderer.domElement.style.width = "100%"; renderer.domElement.style.height = "100%";
      renderer.domElement.style.touchAction = "none";
      el.appendChild(renderer.domElement);

      const scene = new THREE.Scene();
      scene.background = new THREE.Color("#dfe9f3");
      scene.fog = new THREE.Fog("#dfe9f3", 90, 180);
      scene.add(new THREE.HemisphereLight("#ffffff", "#b9a98f", 1.1));
      const sun = new THREE.DirectionalLight("#fff4e0", 2.1);
      sun.position.set(18, 30, 14); sun.castShadow = true; sun.shadow.mapSize.set(2048, 2048);
      sun.shadow.camera.left = -30; sun.shadow.camera.right = 30; sun.shadow.camera.top = 30; sun.shadow.camera.bottom = -30; sun.shadow.bias = -0.0006;
      scene.add(sun);
      // Light bounced up off the patio, so the ceiling's real color shows from underneath.
      const bounce = new THREE.DirectionalLight("#fff8ee", 1.1); bounce.position.set(4, -10, 6); scene.add(bounce);
      // Yard: pavers under the pergola on a big patch of grass.
      const ground = new THREE.Mesh(new THREE.CircleGeometry(160, 48), new THREE.MeshStandardMaterial({ color: "#a9bd8b", roughness: 1 }));
      ground.rotation.x = -Math.PI / 2; ground.receiveShadow = true; scene.add(ground);

      const camera = new THREE.PerspectiveCamera(40, 1, 0.1, 400);
      const controls = new OrbitControls(camera, renderer.domElement);
      controls.enableDamping = true; controls.dampingFactor = 0.08; controls.minDistance = 4; controls.maxDistance = 110;
      controls.maxPolarAngle = Math.PI * 0.495; controls.autoRotateSpeed = 0.8; controls.autoRotate = autoSpin;
      controls.addEventListener("start", () => { controls.autoRotate = false; });
      const { pos, target } = viewFor("corner", latest.current);
      camera.position.copy(pos); controls.target.copy(target); controls.update();
      st.current = { renderer, scene, camera, controls, model: null, ground, sun };

      const resize = () => {
        const w = el.clientWidth || 1, h = el.clientHeight || 1;
        renderer.setSize(w, h, false); camera.aspect = w / h; camera.updateProjectionMatrix();
      };
      resize();
      const ro = new ResizeObserver(resize); ro.observe(el);
      // Only draw while it's on screen (saves the iPad's battery on long proposals).
      let visible = true;
      const io = new IntersectionObserver(([e]) => { visible = e.isIntersecting; }, { threshold: 0 }); io.observe(el);
      let t = 0;
      renderer.setAnimationLoop((now) => {
        if (!visible) return;
        const dt = t ? Math.min(0.05, (now - t) / 1000) : 0; t = now;
        controls.update();
        st.current?.model?.traverse((o) => { if (o.name === "blades") o.rotation.y += dt * 2.2; });
        renderer.render(scene, camera);
      });
      return () => {
        renderer.setAnimationLoop(null); ro.disconnect(); io.disconnect(); controls.dispose();
        if (st.current?.model) disposeTree(st.current.model);
        disposeTree(scene); renderer.dispose(); renderer.domElement.remove(); st.current = null;
      };
      // eslint-disable-next-line react-hooks/exhaustive-deps
    }, []);

    // Rebuild the model when the design changes. Re-frame only when the size changes a lot.
    const sizeKey = `${design.width}|${design.depth}|${design.height}|${design.mount}|${design.wall}`; // posts changing doesn't move the camera
    const lastSize = useRef<string | null>(null);
    useEffect(() => {
      const s = st.current; if (!s) return;
      if (s.model) { s.scene.remove(s.model); disposeTree(s.model); }
      s.model = buildPergola(design, palette);
      s.scene.add(s.model);
      // Pavers sized to the pergola.
      const { W, D } = dims(design);
      const pad = s.scene.getObjectByName("pad");
      if (pad) { s.scene.remove(pad); disposeTree(pad); }
      const att = design.mount === "attached";
      const side = sideWall(design);
      const p = new THREE.Mesh(new THREE.PlaneGeometry(side ? W + 3 : W + 6, att ? D + 3 : D + 6), new THREE.MeshStandardMaterial({ color: "#d8cdb9", roughness: 0.95 }));
      p.name = "pad"; p.rotation.x = -Math.PI / 2; p.position.set(side === "left" ? 1.5 : side === "right" ? -1.5 : 0, 0.02, att ? 1.5 : 0); p.receiveShadow = true; s.scene.add(p);
      if (lastSize.current !== null && lastSize.current !== sizeKey) {
        const { pos, target } = viewFor("corner", design);
        s.camera.position.copy(pos); s.controls.target.copy(target); s.controls.update();
      }
      lastSize.current = sizeKey;
    }, [design, palette, sizeKey]);

    return <div ref={host} className={className} />;
  });
