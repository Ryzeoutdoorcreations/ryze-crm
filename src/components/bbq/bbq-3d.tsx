"use client";
import { forwardRef, useEffect, useImperativeHandle, useRef } from "react";
import * as THREE from "three";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";
import { RoomEnvironment } from "three/examples/jsm/environments/RoomEnvironment.js";
import {
  BAR_H, BLACKSTONE_NOTCH, COUNTER_H, DEPTH, TOP_T, faceFinish, frontSpan, faceHeight, fromYard, islandOutline, islandRuns, itemProblems, legOuterKey, pitFoot, runOf, toYard,
  type Accessory, type BbqDesign, type BbqPalette, type FaceKey, type Finish, type Firepit, type Island, type Pt, type Run,
} from "@/lib/bbq-design";

export type BbqViewName = "corner" | "front" | "back" | "top";
export type Bbq3DHandle = { snapshot: () => string | null; setView: (v: BbqViewName) => void };

/*
 * Units are feet. The yard is the XZ plane, Y is up. Each island is built in its own coordinates (see src/lib/bbq-design.ts:
 * main run centered on 0,0, cook side toward +Z) and then turned and moved into place.
 * Textures (stucco, stacked stone, countertop, pavers) are drawn on canvases once per color and reused.
 */

// ───────────── Textures ─────────────
const texCache = new Map<string, THREE.Texture>();
/** Photo textures still loading; "View in your yard" waits for them so the AR copy has the real stone and tile. */
const loading = new Set<Promise<void>>();
export async function texturesReady(maxMs = 8000) {
  await Promise.race([Promise.all([...loading]), new Promise((r) => setTimeout(r, maxMs))]);
}
function canvasTex(key: string, size: number, draw: (g: CanvasRenderingContext2D, s: number) => void, color = true) {
  const hit = texCache.get(key); if (hit) return hit;
  const c = document.createElement("canvas"); c.width = c.height = size;
  const g = c.getContext("2d")!;
  draw(g, size);
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 8;
  if (color) t.colorSpace = THREE.SRGBColorSpace;
  texCache.set(key, t);
  return t;
}
/** Small seeded random so a texture looks the same every time. */
function rng(seed: number) { let s = seed >>> 0 || 1; return () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; }; }
function shade(hex: string, f: number) {
  const c = new THREE.Color(hex); const hsl = { h: 0, s: 0, l: 0 }; c.getHSL(hsl);
  c.setHSL(hsl.h, hsl.s, Math.min(1, Math.max(0, hsl.l + f)));
  return `#${c.getHexString()}`;
}
function hashStr(s: string) { let h = 2166136261; for (const ch of s) h = Math.imul(h ^ ch.charCodeAt(0), 16777619); return h >>> 0; }

/** Stucco: the color with a fine sand-finish speckle and soft trowel blotches. One tile = 2 ft. */
const stuccoTex = (hex: string) => canvasTex(`stucco${hex}`, 256, (g, s) => {
  const r = rng(hashStr(hex));
  g.fillStyle = hex; g.fillRect(0, 0, s, s);
  for (let i = 0; i < 26; i++) { g.fillStyle = shade(hex, (r() - 0.5) * 0.06); g.globalAlpha = 0.35; g.beginPath(); g.ellipse(r() * s, r() * s, 20 + r() * 50, 12 + r() * 30, r() * 3, 0, 7); g.fill(); }
  g.globalAlpha = 1;
  for (let i = 0; i < 5000; i++) { g.fillStyle = shade(hex, (r() - 0.5) * 0.16); g.fillRect(r() * s, r() * s, 1 + r(), 1 + r()); }
});
/** Stacked stone (ledgestone): thin strips of stone in rows, color varied around the pick, dark gaps. One tile = 2 ft. */
function stoneStrips(hex: string) {
  const r = rng(hashStr(hex) ^ 0x5a5a);
  const px = 512 / 24; // px per inch
  const rows: { y: number; h: number; pieces: { x: number; w: number; c: string }[] }[] = [];
  let y = 0;
  while (y < 512) {
    const h = Math.min(512 - y, (1.4 + r() * 2.4) * px);
    const pieces: { x: number; w: number; c: string }[] = [];
    let x = -r() * 120;
    while (x < 512) { const w = (5 + r() * 13) * px; pieces.push({ x, w, c: shade(hex, (r() - 0.5) * 0.26) }); x += w; }
    rows.push({ y, h, pieces }); y += h;
  }
  return rows;
}
const stoneTex = (hex: string) => canvasTex(`stone${hex}`, 512, (g) => {
  const r = rng(hashStr(hex));
  g.fillStyle = shade(hex, -0.32); g.fillRect(0, 0, 512, 512);
  for (const row of stoneStrips(hex)) for (const p of row.pieces) {
    const gap = 2 + r() * 2;
    g.fillStyle = p.c; g.fillRect(p.x + gap, row.y + gap, p.w - gap * 2, row.h - gap * 2);
    g.fillStyle = "rgba(255,255,255,0.12)"; g.fillRect(p.x + gap, row.y + gap, p.w - gap * 2, 2); // light on the top edge
    g.fillStyle = "rgba(0,0,0,0.18)"; g.fillRect(p.x + gap, row.y + row.h - gap - 2, p.w - gap * 2, 2);
    for (let i = 0; i < (p.w * row.h) / 60; i++) { g.fillStyle = shade(p.c, (r() - 0.5) * 0.14); g.fillRect(p.x + r() * p.w, row.y + r() * row.h, 2, 2); }
  }
});
const stoneBump = (hex: string) => canvasTex(`stoneb${hex}`, 512, (g) => {
  const r = rng(hashStr(hex) ^ 77);
  g.fillStyle = "#000"; g.fillRect(0, 0, 512, 512);
  for (const row of stoneStrips(hex)) for (const p of row.pieces) {
    const v = 150 + Math.floor(r() * 100); g.fillStyle = `rgb(${v},${v},${v})`; g.fillRect(p.x + 3, row.y + 3, p.w - 6, row.h - 6);
  }
}, false);
/**
 * A photo of the real material (the stacked stone pictures in Settings) made into a repeating texture: the edges are
 * cross-faded into each other so there's no seam where it repeats. Shows the flat color until the picture loads. One tile = 2 ft.
 */
/** Copies of a photo texture (stoneLook), so they upload again when the photo arrives */
const texCopies = new WeakMap<THREE.Texture, THREE.Texture[]>();
function photoTex(url: string, hex: string, seamless = true, repeat = 1, tint = 0) {
  const key = `img${url}${seamless}${repeat}${tint ? hex + tint : ""}`;
  const hit = texCache.get(key); if (hit) return hit;
  const S = 512, c = document.createElement("canvas"); c.width = c.height = S;
  const g = c.getContext("2d")!; g.fillStyle = hex; g.fillRect(0, 0, S, S);
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 8; t.colorSpace = THREE.SRGBColorSpace; t.repeat.set(repeat, repeat);
  texCache.set(key, t);
  const img = new Image(); img.crossOrigin = "anonymous";
  let done = () => {};
  const wait = new Promise<void>((r) => { done = r; }); loading.add(wait);
  const finish = () => { loading.delete(wait); done(); };
  img.onerror = finish;
  img.onload = () => {
    const blend = (src: CanvasImageSource, w: number, h: number, horiz: boolean) => {
      const B = Math.round((horiz ? w : h) * 0.14);
      const out = document.createElement("canvas"); out.width = horiz ? w - B : w; out.height = horiz ? h : h - B;
      const o = out.getContext("2d")!; o.drawImage(src, 0, 0);
      // The strip just past the cut, laid over the start and faded out, so the last pixel meets the first.
      const strip = document.createElement("canvas"); strip.width = horiz ? B : w; strip.height = horiz ? h : B;
      const s = strip.getContext("2d")!;
      if (horiz) s.drawImage(src, w - B, 0, B, h, 0, 0, B, h); else s.drawImage(src, 0, h - B, w, B, 0, 0, w, B);
      const fade = horiz ? s.createLinearGradient(0, 0, B, 0) : s.createLinearGradient(0, 0, 0, B);
      fade.addColorStop(0, "rgba(0,0,0,1)"); fade.addColorStop(1, "rgba(0,0,0,0)");
      s.globalCompositeOperation = "destination-in"; s.fillStyle = fade; s.fillRect(0, 0, strip.width, strip.height);
      o.drawImage(strip, 0, 0);
      return out;
    };
    // Tile photos (countertops) already repeat cleanly; stone photos get their edges blended.
    const src = seamless ? (() => { const a = blend(img, img.naturalWidth, img.naturalHeight, true); return blend(a, a.width, a.height, false); })() : img;
    if (tint) { // a gray texture photo (stucco) shading the picked color
      g.globalAlpha = tint; g.globalCompositeOperation = "multiply"; g.drawImage(src, 0, 0, S, S);
      g.globalAlpha = 1; g.globalCompositeOperation = "source-over";
    } else g.drawImage(src, 0, 0, S, S);
    t.needsUpdate = true;
    // copies made for walls of their own size (stoneLook) upload again too
    for (const c of texCopies.get(t) ?? []) c.needsUpdate = true;
    finish();
  };
  img.src = url;
  return t;
}
/** The stacked stone look (photo when there is one), for stone facing outside the BBQ builder (site drawing walls). A copy of
 *  the picture per call so each wall can scale it: `repeatU` × `repeatV` tiles of 2 ft. */
export function stoneLook(hex: string, img: string | null | undefined, repeatU: number, repeatV: number) {
  const copy = (t: THREE.Texture) => { const c = t.clone(); c.repeat.set(repeatU, repeatV); c.needsUpdate = true; texCopies.set(t, [...(texCopies.get(t) ?? []), c]); return c; };
  const map = copy(img ? photoTex(img, hex) : stoneTex(hex)), bump = copy(img ? photoTex(img, hex) : stoneBump(hex));
  return new THREE.MeshStandardMaterial({ map, bumpMap: bump, bumpScale: img ? 1.6 : 2.2, roughness: 0.9, metalness: 0 });
}
/** Countertop: plain porcelain/quartz, marble veining for marble-look colors, speckles for granite, mottled for concrete, grain for wood. One tile = 4 ft. */
const counterTex = (hex: string, colorName: string, style: string) => canvasTex(`ct${hex}${colorName}${style}`, 1024, (g, s) => {
  const r = rng(hashStr(hex + colorName + style));
  g.fillStyle = hex; g.fillRect(0, 0, s, s);
  const name = `${colorName} ${style}`.toLowerCase();
  if (/wood|walnut|oak/.test(name)) {
    for (let x = 0; x < s; x += 128) { g.fillStyle = shade(hex, (r() - 0.5) * 0.08); g.fillRect(x, 0, 126, s); }
    g.strokeStyle = shade(hex, -0.12); g.globalAlpha = 0.35;
    for (let i = 0; i < 140; i++) { const x = r() * s; g.lineWidth = 1 + r() * 2; g.beginPath(); g.moveTo(x, 0); g.bezierCurveTo(x + (r() - 0.5) * 30, s / 3, x + (r() - 0.5) * 30, (2 * s) / 3, x + (r() - 0.5) * 20, s); g.stroke(); }
    g.globalAlpha = 1;
  } else if (/calacatta|carrara|statuario|marble/.test(name)) {
    const gold = /calacatta/.test(name);
    for (let i = 0; i < 18; i++) {
      g.strokeStyle = gold && r() > 0.5 ? "rgba(176,146,98,0.55)" : `rgba(110,112,118,${0.25 + r() * 0.35})`;
      g.lineWidth = 0.8 + r() * (i < 4 ? 5 : 2.2);
      g.beginPath(); let x = r() * s, y = -20; g.moveTo(x, y);
      while (y < s + 20) { const nx = x + (r() - 0.35) * 180, ny = y + 60 + r() * 140; g.quadraticCurveTo(x + (r() - 0.5) * 120, (y + ny) / 2, nx, ny); x = nx; y = ny; }
      g.stroke();
    }
    g.filter = "blur(1px)"; g.drawImage(g.canvas, 0, 0); g.filter = "none";
  } else if (/granite/.test(name)) {
    for (let i = 0; i < 26000; i++) { const t = r(); g.fillStyle = t < 0.45 ? shade(hex, -0.25 - r() * 0.2) : t < 0.8 ? shade(hex, 0.12 + r() * 0.15) : shade("#8a6a4a", (r() - 0.5) * 0.2); g.fillRect(r() * s, r() * s, 1 + r() * 3, 1 + r() * 3); }
  } else if (/concrete/.test(name)) {
    for (let i = 0; i < 60; i++) { g.fillStyle = shade(hex, (r() - 0.5) * 0.08); g.globalAlpha = 0.25; g.beginPath(); g.ellipse(r() * s, r() * s, 40 + r() * 120, 30 + r() * 90, r() * 3, 0, 7); g.fill(); }
    g.globalAlpha = 1;
    for (let i = 0; i < 7000; i++) { g.fillStyle = shade(hex, (r() - 0.5) * 0.12); g.fillRect(r() * s, r() * s, 1.5, 1.5); }
  } else if (/travertine/.test(name)) {
    for (let i = 0; i < 90; i++) { g.strokeStyle = shade(hex, (r() - 0.6) * 0.1); g.lineWidth = 1 + r() * 4; g.globalAlpha = 0.4; g.beginPath(); const y = r() * s; g.moveTo(0, y); g.lineTo(s, y + (r() - 0.5) * 30); g.stroke(); }
    g.globalAlpha = 1;
  } else {
    for (let i = 0; i < 9000; i++) { g.fillStyle = shade(hex, (r() - 0.5) * 0.06); g.fillRect(r() * s, r() * s, 1.5, 1.5); }
  }
});
const paverTex = () => canvasTex("pavers", 512, (g) => {
  const r = rng(91);
  g.fillStyle = "#a99c88"; g.fillRect(0, 0, 512, 512);
  // 1 ft × 2 ft travertine-look pavers; one tile = 4 ft (128 px per ft).
  for (let row = 0; row < 4; row++) for (let col = -1; col < 3; col++) {
    const x = col * 256 + (row % 2 ? 128 : 0), y = row * 128;
    g.fillStyle = shade("#ddd0bb", (r() - 0.5) * 0.07); g.fillRect(x + 3, y + 3, 250, 122);
    for (let i = 0; i < 160; i++) { g.fillStyle = shade("#ddd0bb", (r() - 0.6) * 0.1); g.fillRect(x + 3 + r() * 250, y + 3 + r() * 122, 2 + r() * 5, 1 + r() * 2); }
  }
});

// ───────────── Materials and shapes ─────────────
type Mats = { stucco: THREE.Material; stone: THREE.Material; counter: THREE.Material; cap: THREE.Material; steel: THREE.Material; darkSteel: THREE.Material; black: THREE.Material; glass: THREE.Material };
/** Countertop (or fire pit cap) material: the tile photo when there is one (about 3 ft per picture; slab textures are in feet), else drawn. */
function topMat(hex: string, img: string | null, name: string, style: string) {
  const ct = img ? photoTex(img, hex, false, 1 / 3) : counterTex(hex, name, style).clone();
  if (!img) { ct.needsUpdate = true; ct.repeat.set(0.25, 0.25); }
  const st = style.toLowerCase();
  return new THREE.MeshStandardMaterial({ map: ct, roughness: img ? 0.3 : /concrete/.test(st) || /concrete/i.test(name) ? 0.75 : /wood/i.test(name) ? 0.55 : 0.22, metalness: 0.02 });
}
function makeMats(pal: BbqPalette): Mats {
  return {
    cap: topMat(pal.cap, pal.capImg, pal.capName, pal.counterStyle),
    // Stucco: the smooth/textured photo (about 1 ft across) shades the color and gives the bumps.
    stucco: pal.stuccoImg
      ? new THREE.MeshStandardMaterial({ map: photoTex(pal.stuccoImg, pal.stucco, true, 2, /sandblast/.test(pal.stuccoImg) ? 0.32 : 0.28),
        bumpMap: photoTex(pal.stuccoImg, "#808080", true, 2), bumpScale: /sandblast/.test(pal.stuccoImg) ? 1.4 : 1, roughness: 0.95, metalness: 0 })
      : new THREE.MeshStandardMaterial({ map: stuccoTex(pal.stucco), roughness: 0.95, metalness: 0 }),
    stone: pal.stoneImg
      ? new THREE.MeshStandardMaterial({ map: photoTex(pal.stoneImg, pal.stone), bumpMap: photoTex(pal.stoneImg, pal.stone), bumpScale: 1.6, roughness: 0.9, metalness: 0 })
      : new THREE.MeshStandardMaterial({ map: stoneTex(pal.stone), bumpMap: stoneBump(pal.stone), bumpScale: 2.2, roughness: 0.92, metalness: 0 }),
    counter: topMat(pal.counter, pal.counterImg, pal.counterName, pal.counterStyle),
    steel: new THREE.MeshStandardMaterial({ color: "#c8ccd0", metalness: 0.85, roughness: 0.28 }),
    darkSteel: new THREE.MeshStandardMaterial({ color: "#6f747a", metalness: 0.8, roughness: 0.35 }),
    black: new THREE.MeshStandardMaterial({ color: "#1d1d1f", metalness: 0.3, roughness: 0.55 }),
    glass: new THREE.MeshStandardMaterial({ color: "#20262c", metalness: 0.6, roughness: 0.1 }),
  };
}
function mesh(geo: THREE.BufferGeometry, m: THREE.Material | THREE.Material[], x = 0, y = 0, z = 0) {
  const o = new THREE.Mesh(geo, m); o.position.set(x, y, z); o.castShadow = true; o.receiveShadow = true; return o;
}
const box = (w: number, h: number, d: number, m: THREE.Material, x = 0, y = 0, z = 0) => mesh(new THREE.BoxGeometry(w, h, d), m, x, y, z);
/** A flat panel whose texture repeats every 2 ft (UVs in 2 ft units). */
function facePlane(len: number, h: number, m: THREE.Material) {
  const geo = new THREE.PlaneGeometry(len, h);
  const uv = geo.attributes.uv as THREE.BufferAttribute;
  for (let i = 0; i < uv.count; i++) uv.setXY(i, (uv.getX(i) * len) / 2, (uv.getY(i) * h) / 2);
  return mesh(geo, m);
}
/** A slab in the shape of a polygon (island coordinates), `t` thick, top at `top`. Texture UVs are in feet. */
function slab(poly: Pt[], t: number, top: number, m: THREE.Material, holes: Pt[][] = []) {
  const sh = new THREE.Shape(poly.map((p) => new THREE.Vector2(p.x, -p.z)));
  for (const h of holes) sh.holes.push(new THREE.Path(h.map((p) => new THREE.Vector2(p.x, -p.z))));
  const geo = new THREE.ExtrudeGeometry(sh, { depth: t, bevelEnabled: true, bevelThickness: 0.015, bevelSize: 0.015, bevelSegments: 2, curveSegments: 48 });
  const o = mesh(geo, m); o.rotation.x = -Math.PI / 2; o.position.y = top - t - 0.015; return o;
}
/** The outline pushed out by `o` per edge (0 on edges that shouldn't overhang). */
function offsetPoly(edges: { a: Pt; out: Pt }[], o: number[]): Pt[] {
  return edges.map((e, k) => {
    const prev = edges[(k - 1 + edges.length) % edges.length], po = o[(k - 1 + edges.length) % edges.length];
    return { x: e.a.x + prev.out.x * po + e.out.x * o[k], z: e.a.z + prev.out.z * po + e.out.z * o[k] };
  });
}
const yaw = (n: Pt) => Math.atan2(n.x, n.z);

// ───────────── Accessories ─────────────
const knobs = (g: THREE.Group, n: number, w: number, y: number, z: number, m: THREE.Material) => {
  for (let i = 0; i < n; i++) { const k = mesh(new THREE.CylinderGeometry(0.07, 0.08, 0.09, 16), m, -w / 2 + ((i + 0.5) * w) / n, y, z); k.rotation.x = Math.PI / 2; g.add(k); }
};
const handle = (len: number, m: THREE.Material, vertical = false) => {
  const h = new THREE.Group();
  const bar = mesh(new THREE.CylinderGeometry(0.025, 0.025, len, 10), m); if (!vertical) bar.rotation.z = Math.PI / 2; bar.position.z = 0.09; h.add(bar);
  for (const s of [-1, 1]) { const p = mesh(new THREE.CylinderGeometry(0.02, 0.02, 0.09, 8), m); p.rotation.x = Math.PI / 2; p.position.set(vertical ? 0 : (s * len) / 2.4, vertical ? (s * len) / 2.4 : 0, 0.045); h.add(p); }
  return h;
};
/** The Blackstone's black control panel face: orange heat marks round the knobs, the silver band with the orange logo. */
const blackstonePanelTex = () => {
  const hit = texCache.get("blackstonePanel"); if (hit) return hit;
  const W = 1100, H = Math.round((W * BLACKSTONE_NOTCH.drop) / BLACKSTONE_NOTCH.w);
  const c = document.createElement("canvas"); c.width = W; c.height = H;
  const g = c.getContext("2d")!;
  g.fillStyle = "#151517"; g.fillRect(0, 0, W, H);
  g.strokeStyle = "#2c2c30"; g.lineWidth = 6; g.strokeRect(3, 3, W - 6, H - 6);
  // Heat marks: a dashed orange-to-white arc round each burner knob.
  for (const u of BS_KNOBS) {
    const x = u * W, y = 0.34 * H, r = 0.15 * H;
    for (let k = 0; k < 9; k++) {
      const a = Math.PI * (0.75 + (k / 8) * 0.9);
      g.strokeStyle = k < 4 ? "#f26a1b" : "#e8e8e8"; g.lineWidth = 5;
      g.beginPath(); g.moveTo(x + Math.cos(a) * r, y + Math.sin(a) * r); g.lineTo(x + Math.cos(a) * (r + 12), y + Math.sin(a) * (r + 12)); g.stroke();
    }
  }
  // Silver band with the orange BLACKSTONE logo.
  const bx0 = 0.3 * W, bx1 = 0.86 * W, by0 = 0.64 * H, by1 = 0.94 * H;
  const grad = g.createLinearGradient(0, by0, 0, by1); grad.addColorStop(0, "#9a9ca1"); grad.addColorStop(1, "#5d5f64");
  g.fillStyle = grad; g.beginPath(); g.moveTo(bx0 + 40, by0); g.lineTo(bx1 - 40, by0); g.lineTo(bx1, by1); g.lineTo(bx0, by1); g.closePath(); g.fill();
  g.fillStyle = "#f26a1b"; g.font = `900 ${Math.round((by1 - by0) * 0.72)}px Arial, Helvetica, sans-serif`; g.textAlign = "center"; g.textBaseline = "middle";
  g.fillText("BLACKSTONE", (bx0 + bx1) / 2, (by0 + by1) / 2 + 2, bx1 - bx0 - 90);
  // Small white logo and instructions.
  g.fillStyle = "#eeeeee"; g.font = `700 ${Math.round(H * 0.07)}px Arial, sans-serif`; g.textAlign = "left"; g.fillText("BLACKSTONE", 0.035 * W, 0.62 * H);
  g.fillStyle = "#bdbdbd"; for (let k = 0; k < 5; k++) g.fillRect(0.035 * W, 0.7 * H + k * 0.045 * H, 0.16 * W - (k % 2) * 30, 0.018 * H);
  for (let k = 0; k < 6; k++) g.fillRect(0.9 * W, 0.2 * H + k * 0.05 * H, 0.07 * W - (k % 3) * 10, 0.02 * H);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8;
  texCache.set("blackstonePanel", t);
  return t;
};
/** Where the Blackstone's 4 burner knobs sit across its panel (0 = left edge, 1 = right). */
const BS_KNOBS = [0.33, 0.51, 0.69, 0.87];
/**
 * Built-in Blackstone griddle (David's photo, 2026-12-06): black body set into a 36″ countertop cutout, low domed black lid
 * with a black handle and orange end caps, and the black front control panel (4 knobs, orange logo) set in a notch dropped
 * below the countertop, the tile wrapping round the notch. The countertop notch itself is cut in buildIsland.
 */
function buildBlackstone(g: THREE.Group, m: Mats) {
  const top = COUNTER_H, nw = BLACKSTONE_NOTCH.w, drop = BLACKSTONE_NOTCH.drop;
  const black = new THREE.MeshStandardMaterial({ color: "#19191b", metalness: 0.35, roughness: 0.6 });
  const lidMat = new THREE.MeshStandardMaterial({ color: "#1f1f22", metalness: 0.25, roughness: 0.5 });
  const orange = new THREE.MeshStandardMaterial({ color: "#f26a1b", metalness: 0.1, roughness: 0.45 });
  const w = 3.1; // body sits on the countertop just past the 36″ cutout
  // Body and the griddle top's steel edge.
  g.add(box(w, 0.2, 1.85, black, 0, top + 0.1, -0.95));
  g.add(box(w - 0.08, 0.05, 1.7, m.darkSteel, 0, top + 0.225, -0.95));
  // Lid: a low dome across the front-to-back depth, run the full width.
  const zF = 0.1, zB = 1.8, lh = 0.24, dome = 0.52;
  const sh = new THREE.Shape();
  sh.moveTo(zF, 0); sh.lineTo(zF, lh); sh.quadraticCurveTo((zF + zB) / 2, dome, zB, lh); sh.lineTo(zB, 0); sh.closePath();
  const lid = mesh(new THREE.ExtrudeGeometry(sh, { depth: w - 0.06, bevelEnabled: true, bevelThickness: 0.04, bevelSize: 0.04, bevelSegments: 3, curveSegments: 24 }), lidMat);
  lid.rotation.y = Math.PI / 2; lid.position.set(-(w - 0.06) / 2, top + 0.25, 0); g.add(lid);
  // Embossed round logo on the lid top.
  const badge = mesh(new THREE.CylinderGeometry(0.16, 0.16, 0.012, 32), m.darkSteel, 0, top + 0.25 + 0.41, -0.85); badge.rotation.x = -0.08; g.add(badge);
  // Handle: black bar with orange end caps, across the lid's front.
  const hy = top + 0.25 + lh * 0.7, hz = -zF + 0.1;
  const bar = mesh(new THREE.CylinderGeometry(0.045, 0.045, 1.05, 16), black, 0.25, hy, hz); bar.rotation.z = Math.PI / 2; g.add(bar);
  for (const s of [-1, 1]) {
    const post = mesh(new THREE.CylinderGeometry(0.035, 0.035, 0.16, 10), black, 0.25 + s * 0.5, hy, hz - 0.08); post.rotation.x = Math.PI / 2; g.add(post);
    const cap = mesh(new THREE.CylinderGeometry(0.06, 0.06, 0.07, 18), orange, 0.25 + s * 0.5, hy, hz); cap.rotation.z = Math.PI / 2; g.add(cap);
  }
  // Front control panel in the notch, standing just proud of the island's face.
  const py = top - 0.03 - drop / 2;
  const face = new THREE.MeshStandardMaterial({ map: blackstonePanelTex(), metalness: 0.3, roughness: 0.5 });
  g.add(mesh(new THREE.BoxGeometry(nw, drop, 0.08), [black, black, black, black, face, black], 0, py, 0.06));
  for (const u of BS_KNOBS) {
    const x = -nw / 2 + u * nw, y = top - 0.03 - drop * 0.34;
    const k = mesh(new THREE.CylinderGeometry(0.085, 0.095, 0.11, 20), black, x, y, 0.15); k.rotation.x = Math.PI / 2; g.add(k);
    g.add(box(0.025, 0.06, 0.02, orange, x, y + 0.045, 0.21));
  }
  { const ig = mesh(new THREE.CylinderGeometry(0.04, 0.04, 0.06, 12), black, -nw / 2 + 0.12 * nw, top - 0.03 - drop * 0.42, 0.12); ig.rotation.x = Math.PI / 2; g.add(ig); }
  // The tile wraps round the notch: two sides and the bottom, flush with the countertop edge.
  const fw = 0.11, fd = OVER, fz = fd / 2;
  for (const s of [-1, 1]) g.add(box(fw, drop + fw, fd, m.counter, s * (nw / 2 + fw / 2), top - TOP_T - (drop + fw - TOP_T) / 2, fz));
  g.add(box(nw + fw * 2, fw, fd, m.counter, 0, top - drop - fw / 2 - 0.03, fz));
}
/**
 * One price book item, in its own coordinates: origin on the cook-side face at ground level, +X along the run, +Z out
 * toward the cook. `span` = where a front item's top and bottom are (from frontSpan: under the countertop or a grill, or moved down).
 */
function buildItem(a: Accessory, m: Mats, span: { bottom: number; top: number } | null): THREE.Group {
  const g = new THREE.Group();
  const w = a.w, top = COUNTER_H;
  if (a.mount === "top") {
    if (a.kind === "blackstone") {
      buildBlackstone(g, m);
    } else if (a.kind === "grill") {
      g.add(box(w, 0.72, 0.06, m.steel, 0, top - TOP_T - 0.38, 0.03)); // control panel
      knobs(g, Math.max(3, Math.round(w * 1.5)), w * 0.8, top - TOP_T - 0.4, 0.08, m.black);
      g.add(box(w - 0.04, 0.22, 1.85, m.steel, 0, top + 0.11, -1.0)); // firebox lip
      const dome = new THREE.Group();
      const half = mesh(new THREE.CylinderGeometry(0.9, 0.9, w - 0.06, 40, 1, false, 0, Math.PI), m.steel);
      half.rotation.z = Math.PI / 2; dome.add(half);
      const ends = [-1, 1].map((s) => { const c = mesh(new THREE.CircleGeometry(0.9, 40, 0, Math.PI), m.steel); c.rotation.y = (s * Math.PI) / 2; c.rotation.z = Math.PI / 2; c.position.x = (s * (w - 0.06)) / 2; return c; });
      ends.forEach((e) => dome.add(e));
      dome.scale.set(1, 0.5, 1); dome.position.set(0, top + 0.22, -1.0); g.add(dome);
      const hd = handle(w * 0.7, m.steel); hd.position.set(0, top + 0.5, -0.14); g.add(hd);
      g.add(box(0.28, 0.05, 0.05, m.black, w / 2 - 0.35, top + 0.55, -0.12)); // thermometer
    } else if (a.kind === "sink") {
      g.add(box(w, 0.02, 1.4, m.darkSteel, 0, top + 0.005, -1.2));
      g.add(box(w - 0.25, 0.021, 1.1, m.black, 0, top + 0.01, -1.2));
      const tap = mesh(new THREE.TorusGeometry(0.35, 0.035, 10, 24, Math.PI), m.steel, 0, top + 0.6, -2.0); tap.rotation.y = Math.PI / 2; g.add(tap);
      g.add(mesh(new THREE.CylinderGeometry(0.04, 0.05, 0.6, 12), m.steel, 0, top + 0.3, -2.35));
    } else {
      // burner, griddle, ice chest: a steel box with a lid, knobs on the front if it cooks
      const cook = a.kind !== "ice";
      g.add(box(w - 0.04, a.kind === "griddle" ? 0.16 : 0.12, 1.7, cook ? m.steel : m.darkSteel, 0, top + 0.07, -1.0));
      if (a.kind === "griddle") g.add(box(w - 0.3, 0.02, 1.4, m.black, 0, top + 0.16, -1.0));
      if (a.kind === "burner") for (const s of [-1, 1]) { const ring = mesh(new THREE.TorusGeometry(0.22, 0.03, 8, 24), m.black, (s * w) / 4, top + 0.15, -1.0); ring.rotation.x = Math.PI / 2; g.add(ring); }
      if (cook) { g.add(box(w, 0.45, 0.06, m.steel, 0, top - TOP_T - 0.25, 0.03)); knobs(g, a.kind === "griddle" ? 3 : 2, w * 0.7, top - TOP_T - 0.25, 0.08, m.black); }
    }
  } else if (a.mount === "front") {
    const yTop = span?.top ?? top - TOP_T - 0.28;
    const h = span ? span.top - span.bottom : Math.max(0.6, Math.min(a.h, yTop - 0.25));
    const y = yTop - h / 2;
    const panel = (pw: number, ph: number, px: number, py: number, mat = m.steel) => { const p = box(pw, ph, 0.05, mat, px, py, 0.025); g.add(p); return p; };
    const frame = () => panel(w, h, 0, y, m.darkSteel);
    if (a.kind === "fridge") {
      frame(); panel(w - 0.12, h - 0.12, 0, y, m.glass).position.z = 0.055;
      const hd = handle(h * 0.7, m.steel, true); hd.position.set(w / 2 - 0.15, y, 0.05); g.add(hd);
    } else if (a.kind === "double") {
      frame();
      for (const s of [-1, 1]) { panel(w / 2 - 0.05, h - 0.08, (s * w) / 4, y).position.z = 0.05; const hd = handle(h * 0.5, m.steel, true); hd.position.set(s * 0.12, y, 0.07); g.add(hd); }
    } else if (a.kind === "doorDrawer") {
      frame();
      panel(w / 2 - 0.05, h - 0.08, -w / 4, y).position.z = 0.05;
      { const hd = handle(h * 0.5, m.steel, true); hd.position.set(-0.12, y, 0.07); g.add(hd); }
      for (const k of [0, 1]) { const dy = y + h / 4 - (k * h) / 2; panel(w / 2 - 0.05, h / 2 - 0.06, w / 4, dy).position.z = 0.05; const hd = handle(w * 0.25, m.steel); hd.position.set(w / 4, dy + h / 8, 0.07); g.add(hd); }
    } else if (a.kind === "drawers" || a.kind === "trash") {
      frame();
      const n = a.kind === "trash" ? 1 : 3;
      for (let k = 0; k < n; k++) { const dh = (h - 0.06) / n, dy = y + h / 2 - 0.03 - dh * (k + 0.5); panel(w - 0.08, dh - 0.05, 0, dy).position.z = 0.05; const hd = handle(w * 0.5, m.steel); hd.position.set(0, dy + dh / 2 - 0.12, 0.07); g.add(hd); }
    } else {
      frame(); panel(w - 0.08, h - 0.08, 0, y).position.z = 0.05;
      const hd = handle(Math.min(w, h) * 0.55, m.steel, h > w); hd.position.set(h > w ? w / 2 - 0.15 : 0, h > w ? y : y + h / 2 - 0.14, 0.07); g.add(hd);
    }
  }
  return g;
}

// ───────────── Islands ─────────────
const OVER = 0.125, BAR_T = 0.33, BAR_OVER = 0.85;
function buildIsland(i: Island, n: number, design: BbqDesign, acc: Map<string, Accessory>, m: Mats, selected: string | null, bad: Set<string>) {
  const g = new THREE.Group();
  g.position.set(i.x, 0, i.z); g.rotation.y = (i.rot * Math.PI) / 180;
  const edges = islandOutline(i);
  const finishM = (f: Finish) => (f === "stone" ? m.stone : m.stucco);
  const barOn = (k: FaceKey) => (k === "back" && i.bar) || (i.shape === "L" && i.barLeg && k === legOuterKey(i));
  // Sides
  for (const e of edges) {
    const fin = faceFinish(i, e.key);
    const h = faceHeight(i, e.key) - (barOn(e.key) ? TOP_T : TOP_T);
    const stone = fin === "stone";
    const p = facePlane(e.len + (stone ? 0.1 : 0), h, finishM(fin));
    p.position.set((e.a.x + e.b.x) / 2 + e.out.x * (stone ? 0.05 : 0), h / 2, (e.a.z + e.b.z) / 2 + e.out.z * (stone ? 0.05 : 0));
    p.rotation.y = yaw(e.out); p.userData.face = { island: n, key: e.key }; g.add(p);
    // a dark toe line where the island meets the patio
    const toe = box(e.len, 0.06, 0.02, m.black, (e.a.x + e.b.x) / 2 + e.out.x * 0.01, 0.03, (e.a.z + e.b.z) / 2 + e.out.z * 0.01); toe.rotation.y = yaw(e.out); toe.castShadow = false; g.add(toe);
  }
  // Countertop: 1½″ overhang all round except where a bar wall rises.
  const offs = edges.map((e) => (barOn(e.key) ? 0 : OVER));
  const poly = notchBlackstones(offsetPoly(edges, offs), edges, offs, i, design.items.filter((p) => p.island === n && acc.get(p.productId)?.kind === "blackstone"));
  g.add(slab(poly, TOP_T, COUNTER_H, m.counter));
  // Bar: a raised wall along the edge, faced like that side, with a bar top hanging out over the stools.
  for (const e of edges) {
    if (!barOn(e.key)) continue;
    const fin = finishM(faceFinish(i, e.key));
    const dir = { x: (e.b.x - e.a.x) / e.len, z: (e.b.z - e.a.z) / e.len };
    const mid = { x: (e.a.x + e.b.x) / 2, z: (e.a.z + e.b.z) / 2 };
    const rise = BAR_H - TOP_T - COUNTER_H;
    const inner = facePlane(e.len, rise, fin); inner.position.set(mid.x - e.out.x * BAR_T, COUNTER_H + rise / 2, mid.z - e.out.z * BAR_T); inner.rotation.y = yaw({ x: -e.out.x, z: -e.out.z });
    inner.userData.face = { island: n, key: e.key }; g.add(inner);
    for (const s of [0, 1]) {
      const end = facePlane(BAR_T, rise, fin); const at = s ? e.b : e.a;
      end.position.set(at.x - e.out.x * BAR_T / 2, COUNTER_H + rise / 2, at.z - e.out.z * BAR_T / 2); end.rotation.y = yaw(s ? dir : { x: -dir.x, z: -dir.z }); g.add(end);
    }
    const topW = BAR_T + BAR_OVER;
    const bt = box(e.len + 0.25, TOP_T, topW, m.counter, mid.x + e.out.x * (topW / 2 - BAR_T), BAR_H - TOP_T / 2, mid.z + e.out.z * (topW / 2 - BAR_T));
    bt.rotation.y = yaw(e.out); g.add(bt);
    // Stools, one every 2 ft.
    const nS = Math.max(1, Math.floor(e.len / 2.1));
    for (let k = 0; k < nS; k++) {
      const t = (k + 0.5) / nS, at = { x: e.a.x + (e.b.x - e.a.x) * t + e.out.x * 1.55, z: e.a.z + (e.b.z - e.a.z) * t + e.out.z * 1.55 };
      g.add(stool(at, m));
    }
  }
  // Items on this island.
  const mine = design.items.filter((p) => p.island === n);
  for (const p of mine) {
    const a = acc.get(p.productId); if (!a || a.mount === "none") continue;
    const R = runOf(i, p.run);
    const item = buildItem(a, m, a.mount === "front" ? frontSpan(design, acc, p) : null);
    placeOnRun(item, R, p.at);
    item.userData.uid = p.uid;
    if (p.uid === selected || bad.has(p.uid)) {
      const bb = new THREE.Box3().setFromObject(item); const sz = bb.getSize(new THREE.Vector3());
      const sel = new THREE.LineSegments(new THREE.EdgesGeometry(new THREE.BoxGeometry(a.w + 0.12, sz.y + 0.12, a.mount === "top" ? 2.1 : 0.3)),
        new THREE.LineBasicMaterial({ color: bad.has(p.uid) ? "#dc2626" : "#7c3aed", depthTest: false, transparent: true }));
      sel.renderOrder = 10;
      sel.position.set(0, (bb.min.y + bb.max.y) / 2 - item.position.y, a.mount === "top" ? -0.95 : 0.1); item.add(sel);
    }
    g.add(item);
  }
  return g;
}
/**
 * Cuts the Blackstone's front panel notch out of the countertop outline: the countertop stops at the island's face for the
 * panel's width, so the panel sits in the notch (David's photo).
 */
function notchBlackstones(poly: Pt[], edges: ReturnType<typeof islandOutline>, offs: number[], i: Island, items: { run: Run; at: number }[]): Pt[] {
  if (!items.length) return poly;
  const extra = new Map<number, { t: number; pts: Pt[] }[]>();
  const hw = BLACKSTONE_NOTCH.w / 2;
  for (const p of items) {
    const key: FaceKey = p.run === "main" ? "front" : p.run === "leg" ? "legInner" : (p.run as FaceKey);
    const k = edges.findIndex((e) => e.key === key); if (k < 0 || !offs[k]) continue;
    const R = runOf(i, p.run), o = offs[k];
    const at = (s: number, d: number): Pt => ({ x: R.start.x + R.dir.x * (p.at + s) + R.normal.x * d, z: R.start.z + R.dir.z * (p.at + s) + R.normal.z * d });
    const a = poly[k], b = poly[(k + 1) % poly.length], ex = b.x - a.x, ez = b.z - a.z;
    const pts = [at(-hw, o), at(-hw, 0), at(hw, 0), at(hw, o)];
    if (ex * R.dir.x + ez * R.dir.z < 0) pts.reverse();
    const t = (pts[0].x - a.x) * ex + (pts[0].z - a.z) * ez;
    extra.set(k, [...(extra.get(k) ?? []), { t, pts }]);
  }
  return poly.flatMap((p, k) => [p, ...(extra.get(k) ?? []).sort((x, y) => x.t - y.t).flatMap((x) => x.pts)]);
}
function placeOnRun(o: THREE.Object3D, R: ReturnType<typeof islandRuns>[number], at: number) {
  o.position.set(R.start.x + R.dir.x * at, 0, R.start.z + R.dir.z * at);
  o.rotation.y = yaw(R.normal);
}
function stool(at: Pt, m: Mats) {
  const g = new THREE.Group(); g.position.set(at.x, 0, at.z);
  const metal = new THREE.MeshStandardMaterial({ color: "#3b3530", metalness: 0.6, roughness: 0.45 });
  g.add(mesh(new THREE.CylinderGeometry(0.6, 0.55, 0.14, 28), new THREE.MeshStandardMaterial({ color: "#6b4f3a", roughness: 0.7 }), 0, 2.5, 0));
  for (let k = 0; k < 4; k++) { const a = (k * Math.PI) / 2 + Math.PI / 4; const leg = mesh(new THREE.CylinderGeometry(0.035, 0.04, 2.5, 8), metal, Math.cos(a) * 0.38, 1.24, Math.sin(a) * 0.38); leg.rotation.set(Math.sin(a) * 0.08, 0, -Math.cos(a) * 0.08); g.add(leg); }
  const ring = mesh(new THREE.TorusGeometry(0.44, 0.025, 8, 28), metal, 0, 0.85, 0); ring.rotation.x = Math.PI / 2; g.add(ring);
  void m; return g;
}

// ───────────── Fire pits ─────────────
/** A fire pit: built like the islands (stucco or stacked stone sides, countertop cap), square or rectangle, up to 20″ tall. */
function buildFirepit(p: Firepit, n: number, m: Mats) {
  const g = new THREE.Group(); g.position.set(p.x, 0, p.z); g.rotation.y = (p.rot * Math.PI) / 180; g.userData.pit = n;
  const fin = p.finish === "stone" ? m.stone : m.stucco;
  const char = new THREE.MeshStandardMaterial({ color: "#2b2724", roughness: 1 });
  const H = p.height;
  const { w: W, d: D } = pitFoot(p);
  const hw = W / 2, hd = D / 2;
  const pts: Pt[] = [{ x: -hw, z: hd }, { x: hw, z: hd }, { x: hw, z: -hd }, { x: -hw, z: -hd }];
  const outs: Pt[] = [{ x: 0, z: 1 }, { x: 1, z: 0 }, { x: 0, z: -1 }, { x: -1, z: 0 }];
  for (let k = 0; k < 4; k++) {
    const a = pts[k], b = pts[(k + 1) % 4], len = Math.hypot(b.x - a.x, b.z - a.z);
    const face = facePlane(len, H - TOP_T, fin); face.position.set((a.x + b.x) / 2, (H - TOP_T) / 2, (a.z + b.z) / 2); face.rotation.y = yaw(outs[k]); face.userData.pitFace = n; g.add(face);
  }
  const lip = Math.min(0.6, Math.min(W, D) / 4);
  const hole: Pt[] = [{ x: -hw + lip, z: hd - lip }, { x: -hw + lip, z: -hd + lip }, { x: hw - lip, z: -hd + lip }, { x: hw - lip, z: hd - lip }];
  g.add(slab([{ x: -hw - OVER, z: hd + OVER }, { x: hw + OVER, z: hd + OVER }, { x: hw + OVER, z: -hd - OVER }, { x: -hw - OVER, z: -hd - OVER }], TOP_T, H, m.cap, [hole]));
  const bedY = Math.max(0.3, H - 0.75);
  g.add(box(W - lip * 2, 0.02, D - lip * 2, char, 0, bedY, 0));
  const innerM = new THREE.MeshStandardMaterial({ color: "#3a3532", roughness: 1, side: THREE.DoubleSide });
  const ih = H - bedY, iy = bedY + ih / 2;
  g.add(box(W - lip * 2, ih, 0.02, innerM, 0, iy, hd - lip)); g.add(box(W - lip * 2, ih, 0.02, innerM, 0, iy, -hd + lip));
  g.add(box(0.02, ih, D - lip * 2, innerM, hw - lip, iy, 0)); g.add(box(0.02, ih, D - lip * 2, innerM, -hw + lip, iy, 0));
  // Fire spread along the long side.
  const inW = W - lip * 2, inD = D - lip * 2;
  const along = inW >= inD;
  const nF = Math.max(1, Math.round(Math.max(inW, inD) / Math.max(1.2, Math.min(inW, inD))));
  const fireSpots: Pt[] = Array.from({ length: nF }, (_, k) => along ? { x: -inW / 2 + ((k + 0.5) * inW) / nF, z: 0 } : { x: 0, z: -inD / 2 + ((k + 0.5) * inD) / nF });
  const fireR = Math.max(0.25, Math.min(inW / (along ? nF : 1), inD / (along ? 1 : nF)) / 2 - 0.1);
  const bed = bedY;
  // Fire: logs and tall flames for wood, fire glass and a low even flame for gas.
  if (p.fuel === "gas") {
    const glass = new THREE.MeshStandardMaterial({ color: "#2a6f86", metalness: 0.5, roughness: 0.15 });
    const gr = rng(n + 11);
    const pebbles = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(0.06, 0), glass, 260);
    const o = new THREE.Object3D();
    for (let k = 0; k < 260; k++) {
      const s = fireSpots[k % fireSpots.length];
      const a = gr() * Math.PI * 2, d = Math.sqrt(gr()) * (fireR + 0.15);
      o.position.set(s.x + Math.cos(a) * d, bed + 0.06 + gr() * 0.05, s.z + Math.sin(a) * d); o.rotation.set(gr() * 3, gr() * 3, 0); o.updateMatrix(); pebbles.setMatrixAt(k, o.matrix);
    }
    g.add(pebbles);
  } else if (p.fuel === "wood") {
    const wood = new THREE.MeshStandardMaterial({ color: "#5a3b26", roughness: 0.95 });
    for (const s of fireSpots) for (let k = 0; k < 4; k++) {
      const log = mesh(new THREE.CylinderGeometry(0.11, 0.12, Math.min(1.5, fireR * 1.8), 10), wood, s.x, bed + 0.15, s.z);
      log.rotation.set(Math.PI / 2 - 0.25, (k * Math.PI) / 4, 0); g.add(log);
    }
  }
  if (p.fuel) {
    const flameM = [new THREE.MeshBasicMaterial({ color: "#ff7a1a", transparent: true, opacity: 0.85, blending: THREE.AdditiveBlending, depthWrite: false }),
      new THREE.MeshBasicMaterial({ color: "#ffd25a", transparent: true, opacity: 0.8, blending: THREE.AdditiveBlending, depthWrite: false })];
    const fr = rng(n + 5);
    for (const s of fireSpots) {
      const count = p.fuel === "gas" ? 9 : 7;
      for (let k = 0; k < count; k++) {
        const a = fr() * Math.PI * 2, d = fr() * fireR * (p.fuel === "gas" ? 0.9 : 0.5);
        const h = (p.fuel === "gas" ? 0.5 : 1.0) + fr() * (p.fuel === "gas" ? 0.4 : 0.9);
        const f = mesh(new THREE.ConeGeometry(0.16 + fr() * 0.14, h, 10, 1, true), flameM[k % 2], s.x + Math.cos(a) * d, bed + 0.15 + h / 2, s.z + Math.sin(a) * d);
        f.castShadow = false; f.receiveShadow = false; f.name = "flame"; f.userData.phase = fr() * 10; f.userData.h = h; g.add(f);
      }
    }
    const light = new THREE.PointLight("#ff8a3a", 6, 14, 1.6); light.position.set(0, H + 0.8, 0); light.name = "firelight"; g.add(light);
  }
  return g;
}

// ───────────── The whole scene ─────────────
export function bounds(d: BbqDesign) {
  const pts: Pt[] = [];
  for (const i of d.islands) for (const e of islandOutline(i)) pts.push(toYard(i, e.a));
  for (const p of d.firepits) { const { w, d: dd } = pitFoot(p); for (const sx of [-1, 1]) for (const sz of [-1, 1]) pts.push(toYard(p, { x: (sx * w) / 2, z: (sz * dd) / 2 })); }
  if (!pts.length) pts.push({ x: -4, z: -2 }, { x: 4, z: 2 });
  const xs = pts.map((p) => p.x), zs = pts.map((p) => p.z);
  return { minX: Math.min(...xs), maxX: Math.max(...xs), minZ: Math.min(...zs), maxZ: Math.max(...zs) };
}
/** The islands and fire pits as a group; `pad` adds the paver patio under them (the site drawing's 3D yard leaves it off). */
export function build(design: BbqDesign, pal: BbqPalette, acc: Map<string, Accessory>, selected: string | null, withPad = true) {
  const g = new THREE.Group();
  const m = makeMats(pal);
  const bad = new Set(itemProblems(design, acc));
  // An island with its own colors gets its own materials (the steel and glass are shared).
  design.islands.forEach((i, n) => {
    const own = n > 0 && i.look && pal.islands?.[n];
    const mm = own ? { ...makeMats({ ...pal, ...pal.islands[n] }), steel: m.steel, darkSteel: m.darkSteel, black: m.black, glass: m.glass } : m;
    g.add(buildIsland(i, n, design, acc, mm, selected, bad));
  });
  design.firepits.forEach((p, n) => g.add(buildFirepit(p, n, m)));
  if (!withPad) return g;
  // Paver patio under everything.
  const b = bounds(design);
  const W = b.maxX - b.minX + 10, D = b.maxZ - b.minZ + 10;
  const pv = paverTex().clone(); pv.needsUpdate = true; pv.repeat.set(1, 1);
  const geo = new THREE.PlaneGeometry(W, D);
  const uv = geo.attributes.uv as THREE.BufferAttribute; for (let k = 0; k < uv.count; k++) uv.setXY(k, (uv.getX(k) * W) / 4, (uv.getY(k) * D) / 4);
  const pad = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ map: pv, roughness: 0.95 }));
  pad.rotation.x = -Math.PI / 2; pad.position.set((b.minX + b.maxX) / 2, 0.01, (b.minZ + b.maxZ) / 2); pad.receiveShadow = true; g.add(pad);
  return g;
}

function disposeTree(o: THREE.Object3D) {
  o.traverse((c) => {
    const mm = c as THREE.Mesh;
    mm.geometry?.dispose();
    const mat = mm.material as THREE.Material | THREE.Material[] | undefined;
    (Array.isArray(mat) ? mat : mat ? [mat] : []).forEach((x) => {
      // Canvas textures are cached and shared; only the per-build clones are disposed.
      const map = (x as THREE.MeshStandardMaterial).map; if (map && ![...texCache.values()].includes(map)) map.dispose();
      x.dispose();
    });
  });
}

function viewFor(v: BbqViewName, d: BbqDesign) {
  const b = bounds(d);
  const cx = (b.minX + b.maxX) / 2, cz = (b.minZ + b.maxZ) / 2;
  const r = Math.max(8, b.maxX - b.minX, b.maxZ - b.minZ);
  const target = new THREE.Vector3(cx, 2, cz);
  // "Front" looks from the first island's cook side; "Back" from its bar side.
  const i0 = d.islands[0];
  const face = i0 ? (() => { const f = toYard(i0, { x: 0, z: 1 }); return { x: f.x - i0.x, z: f.z - i0.z }; })() : { x: 0, z: 1 };
  const pos = v === "front" ? new THREE.Vector3(cx + face.x * (r * 1.3 + 6), 6.5, cz + face.z * (r * 1.3 + 6))
    : v === "back" ? new THREE.Vector3(cx - face.x * (r * 1.3 + 6), 6.5, cz - face.z * (r * 1.3 + 6))
    : v === "top" ? new THREE.Vector3(cx, r * 2.2 + 8, cz + 0.01)
    : new THREE.Vector3(cx + face.x * (r * 1.05 + 6) + face.z * (r * 0.8 + 4.5), r * 0.6 + 6, cz + face.z * (r * 1.05 + 6) - face.x * (r * 0.8 + 4.5));
  if (v === "top") target.set(cx, 0, cz);
  return { pos, target };
}

export type Bbq3DProps = {
  design: BbqDesign; palette: BbqPalette; accessories: Accessory[]; className?: string; autoSpin?: boolean;
  selected?: string | null; brush?: Finish | null;
  onSelect?: (uid: string | null) => void;
  /** An item was dragged to a new spot (not yet checked for room: the designer fits it). */
  onMove?: (uid: string, island: number, run: Run, at: number) => void;
  /** A side was tapped while a finish brush is on. */
  onFace?: (island: number, key: FaceKey) => void;
};

/** The live 3D outdoor kitchen. One finger turns it, two fingers zoom/pan; drag an appliance or door to move it. */
export const Bbq3D = forwardRef<Bbq3DHandle, Bbq3DProps>(function Bbq3D(props, ref) {
  const { design, palette, accessories, className, autoSpin = false, selected = null } = props;
  const host = useRef<HTMLDivElement>(null);
  const st = useRef<{ renderer: THREE.WebGLRenderer; scene: THREE.Scene; camera: THREE.PerspectiveCamera; controls: OrbitControls; model: THREE.Group | null } | null>(null);
  const latest = useRef(props); latest.current = props;
  const accMap = useRef(new Map<string, Accessory>());
  accMap.current = new Map(accessories.map((a) => [a.id, a]));

  useImperativeHandle(ref, () => ({
    setView(v) {
      const s = st.current; if (!s) return;
      const { pos, target } = viewFor(v, latest.current.design);
      s.camera.position.copy(pos); s.controls.target.copy(target); s.controls.autoRotate = false; s.controls.update();
    },
    snapshot() {
      const s = st.current; if (!s) return null;
      const { renderer, camera, controls, scene } = s;
      const keep = { pos: camera.position.clone(), target: controls.target.clone(), aspect: camera.aspect, size: renderer.getSize(new THREE.Vector2()), ratio: renderer.getPixelRatio() };
      // Hide the selection box for the picture.
      const sel: THREE.Object3D[] = []; s.model?.traverse((o) => { if (o instanceof THREE.LineSegments) { sel.push(o); o.visible = false; } });
      const { pos: far, target } = viewFor("corner", latest.current.design);
      const pos = target.clone().add(far.clone().sub(target).multiplyScalar(0.8));
      renderer.setPixelRatio(1); renderer.setSize(1600, 1000, false);
      camera.aspect = 1.6; camera.position.copy(pos); camera.lookAt(target); camera.updateProjectionMatrix();
      renderer.render(scene, camera);
      const url = renderer.domElement.toDataURL("image/jpeg", 0.86);
      sel.forEach((o) => { o.visible = true; });
      renderer.setPixelRatio(keep.ratio); renderer.setSize(keep.size.x, keep.size.y, false);
      camera.aspect = keep.aspect; camera.position.copy(keep.pos); controls.target.copy(keep.target); camera.updateProjectionMatrix(); controls.update();
      renderer.render(scene, camera);
      return url;
    },
  }), []);

  // Set up once.
  useEffect(() => {
    const el = host.current; if (!el) return;
    const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: false, preserveDrawingBuffer: false });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.toneMappingExposure = 1.0;
    const cv = renderer.domElement;
    cv.style.display = "block"; cv.style.width = "100%"; cv.style.height = "100%"; cv.style.touchAction = "none";
    el.appendChild(cv);

    const scene = new THREE.Scene();
    scene.background = new THREE.Color("#dfe9f3");
    scene.fog = new THREE.Fog("#dfe9f3", 110, 220);
    const pmrem = new THREE.PMREMGenerator(renderer);
    scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    scene.environmentIntensity = 0.55;
    scene.add(new THREE.HemisphereLight("#ffffff", "#b9a98f", 0.65));
    const sun = new THREE.DirectionalLight("#fff4e0", 2.3);
    sun.position.set(22, 34, 18); sun.castShadow = true; sun.shadow.mapSize.set(2048, 2048);
    sun.shadow.camera.left = -40; sun.shadow.camera.right = 40; sun.shadow.camera.top = 40; sun.shadow.camera.bottom = -40; sun.shadow.bias = -0.0005; sun.shadow.normalBias = 0.02;
    scene.add(sun); scene.add(sun.target);
    const ground = new THREE.Mesh(new THREE.CircleGeometry(200, 48), new THREE.MeshStandardMaterial({ color: "#a9bd8b", roughness: 1 }));
    ground.rotation.x = -Math.PI / 2; ground.receiveShadow = true; scene.add(ground);

    const camera = new THREE.PerspectiveCamera(40, 1, 0.1, 500);
    const controls = new OrbitControls(camera, cv);
    controls.enableDamping = true; controls.dampingFactor = 0.08; controls.minDistance = 3; controls.maxDistance = 140;
    controls.maxPolarAngle = Math.PI * 0.49; controls.autoRotateSpeed = 0.7; controls.autoRotate = autoSpin;
    controls.addEventListener("start", () => { controls.autoRotate = false; });
    const { pos, target } = viewFor("corner", latest.current.design);
    camera.position.copy(pos); controls.target.copy(target); controls.update();
    st.current = { renderer, scene, camera, controls, model: null };

    const resize = () => { const w = el.clientWidth || 1, h = el.clientHeight || 1; renderer.setSize(w, h, false); camera.aspect = w / h; camera.updateProjectionMatrix(); };
    resize();
    const ro = new ResizeObserver(resize); ro.observe(el);
    let visible = true;
    const io = new IntersectionObserver(([e]) => { visible = e.isIntersecting; }, { threshold: 0 }); io.observe(el);

    // ── Touch / mouse: drag items, tap sides with the finish brush ──
    const ray = new THREE.Raycaster(); const ndc = new THREE.Vector2();
    const plane = new THREE.Plane(new THREE.Vector3(0, 1, 0), -COUNTER_H);
    const setRay = (e: PointerEvent) => { const r = cv.getBoundingClientRect(); ndc.set(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1); ray.setFromCamera(ndc, camera); };
    const hitOf = (e: PointerEvent) => {
      const s = st.current; if (!s?.model) return null;
      setRay(e);
      for (const h of ray.intersectObject(s.model, true)) {
        let o: THREE.Object3D | null = h.object;
        while (o && o !== s.model) { if (o.userData.uid) return { uid: o.userData.uid as string, obj: o }; if (o.userData.face) return { face: o.userData.face as { island: number; key: FaceKey } }; o = o.parent; }
        if (h.object instanceof THREE.Mesh && !(h.object.material as THREE.Material).transparent) return null;
      }
      return null;
    };
    let down: { x: number; y: number; uid?: string; obj?: THREE.Object3D; face?: { island: number; key: FaceKey }; moved: boolean; drop?: { island: number; run: Run; at: number } } | null = null;
    const onDown = (e: PointerEvent) => {
      if (e.button !== 0 && e.pointerType === "mouse") return;
      const h = hitOf(e);
      down = { x: e.clientX, y: e.clientY, moved: false };
      if (h && "uid" in h && latest.current.onMove) {
        // Selecting happens on release: changing the design now would rebuild the model under the finger.
        down.uid = h.uid; down.obj = h.obj; controls.enabled = false; cv.setPointerCapture(e.pointerId);
      } else if (h && "face" in h && h.face && latest.current.brush) down.face = h.face;
      else if (h && "uid" in h) down.uid = h.uid;
    };
    const onMoveP = (e: PointerEvent) => {
      if (!down) return;
      if (Math.hypot(e.clientX - down.x, e.clientY - down.y) > 6) down.moved = true;
      if (!down.obj || !down.moved) return;
      setRay(e);
      const p3 = new THREE.Vector3(); if (!ray.ray.intersectPlane(plane, p3)) return;
      const d = latest.current.design, item = d.items.find((x) => x.uid === down!.uid), a = item && accMap.current.get(item.productId);
      if (!item || !a) return;
      // Closest run (of any island) to where the finger is.
      let best: { island: number; run: Run; at: number; score: number } | null = null;
      d.islands.forEach((isl, n) => {
        const loc = fromYard(isl, { x: p3.x, z: p3.z });
        for (const R of islandRuns(isl)) {
          const rel = { x: loc.x - R.start.x, z: loc.z - R.start.z };
          const along = rel.x * R.dir.x + rel.z * R.dir.z, across = rel.x * R.normal.x + rel.z * R.normal.z;
          // Closest side wins (the finger over the counter near the back picks the back side).
          const outBy = Math.max(0, -along, along - R.length) + Math.max(0, across - 3, -DEPTH - 3 - across);
          const score = Math.abs(across + (a.mount === "top" ? 0.9 : 0)) * 0.5 + outBy * 3;
          if (!best || score < best.score) best = { island: n, run: R.run, at: Math.min(R.length - a.w / 2, Math.max(a.w / 2, Math.round(along * 4) / 4)), score };
        }
      });
      if (!best) return;
      const b = best as { island: number; run: Run; at: number };
      const isl = d.islands[b.island];
      // Show it there right away (in the island's frame, as a child of the model).
      const R = runOf(isl, b.run);
      const local = { x: R.start.x + R.dir.x * b.at, z: R.start.z + R.dir.z * b.at };
      const w = toYard(isl, local);
      const parent = down.obj.parent!;
      const inv = new THREE.Vector3(w.x, 0, w.z); parent.worldToLocal(inv);
      down.obj.position.set(inv.x, down.obj.position.y, inv.z);
      down.obj.rotation.y = yaw(R.normal) + ((isl.rot - (parent.rotation.y * 180) / Math.PI) * Math.PI) / 180;
      down.drop = b;
    };
    const onUp = (e: PointerEvent) => {
      const dn = down; down = null; controls.enabled = true;
      if (!dn) return;
      try { cv.releasePointerCapture(e.pointerId); } catch { /* not captured */ }
      if (dn.uid && dn.moved && dn.drop) latest.current.onMove?.(dn.uid, dn.drop.island, dn.drop.run, dn.drop.at);
      else if (!dn.moved && dn.face) latest.current.onFace?.(dn.face.island, dn.face.key);
      else if (!dn.moved && dn.uid) latest.current.onSelect?.(dn.uid);
      else if (!dn.moved && !dn.uid) latest.current.onSelect?.(null);
    };
    cv.addEventListener("pointerdown", onDown, { capture: true });
    cv.addEventListener("pointermove", onMoveP);
    cv.addEventListener("pointerup", onUp);
    cv.addEventListener("pointercancel", onUp);

    let t = 0;
    renderer.setAnimationLoop((now) => {
      if (!visible) return;
      t = now / 1000;
      controls.update();
      st.current?.model?.traverse((o) => {
        if (o.name === "flame") { const k = 0.75 + 0.35 * Math.sin(t * 9 + o.userData.phase) * Math.sin(t * 5.3 + o.userData.phase * 2); o.scale.set(1, k, 1); }
        else if (o.name === "firelight") (o as THREE.PointLight).intensity = 5 + Math.sin(t * 11) * 0.8 + Math.sin(t * 7.3) * 0.6;
      });
      renderer.render(scene, camera);
    });
    return () => {
      renderer.setAnimationLoop(null); ro.disconnect(); io.disconnect(); controls.dispose();
      cv.removeEventListener("pointerdown", onDown, { capture: true }); cv.removeEventListener("pointermove", onMoveP); cv.removeEventListener("pointerup", onUp); cv.removeEventListener("pointercancel", onUp);
      if (st.current?.model) disposeTree(st.current.model);
      pmrem.dispose(); renderer.dispose(); cv.remove(); st.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Rebuild the model when anything changes. Re-frame the camera only when islands or fire pits are added or removed.
  const frameKey = `${design.islands.length}|${design.firepits.length}`;
  const lastFrame = useRef<string | null>(null);
  useEffect(() => {
    const s = st.current; if (!s) return;
    if (s.model) { s.scene.remove(s.model); disposeTree(s.model); }
    s.model = build(design, palette, accMap.current, selected);
    s.scene.add(s.model);
    if (lastFrame.current !== null && lastFrame.current !== frameKey) {
      const { pos, target } = viewFor("corner", design);
      s.camera.position.copy(pos); s.controls.target.copy(target); s.controls.update();
    }
    lastFrame.current = frameKey;
  }, [design, palette, accessories, selected, frameKey]);

  return <div ref={host} className={className} />;
});
