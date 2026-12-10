"use client";
/**
 * "View in your yard" (David 2026-12-09): the pergola / BBQ island / site drawing 3D model, at real size, in the customer's
 * colors, placed in the real yard with the iPhone/iPad camera (Apple AR Quick Look).
 *
 * The three.js model (feet) is copied into a clean AR copy (meters, standard materials, no house walls or patio pad, no
 * selection boxes or glow effects), turned into a .usdz file in the browser, then shown:
 *  - Safari on iPhone/iPad: a rel="ar" link to the file opens AR Quick Look.
 *  - The RyzeOS app (1.7+): the ARView plugin (ios/App/App/ShareImage.swift) opens AR Quick Look; the app's web view can't.
 * Real size is locked (no pinch to resize), so what the customer sees is what gets built.
 */
import * as THREE from "three";
import { USDZExporter } from "three/examples/jsm/exporters/USDZExporter.js";
import { Capacitor, registerPlugin } from "@capacitor/core";
import { arAvailable, inNativeApp } from "@/lib/ar-support";

const FT = 0.3048;
/** Objects with these names are left out of the AR copy (the real yard already has them). */
const SKIP = new Set(["house", "pad", "ar-skip"]);

const ARView = registerPlugin<{ show(o: { data: string; name: string }): Promise<{ done: boolean }> }>("ARView");

function standard(m: THREE.Material, cache: Map<THREE.Material, THREE.Material | null>): THREE.Material | null {
  if (cache.has(m)) return cache.get(m)!;
  let out: THREE.Material | null;
  const any = m as THREE.MeshStandardMaterial & THREE.MeshBasicMaterial;
  if ((m as THREE.MeshStandardMaterial).isMeshStandardMaterial) {
    out = m;
  } else if ((m as THREE.MeshBasicMaterial).isMeshBasicMaterial || (m as THREE.MeshLambertMaterial).isMeshLambertMaterial || (m as THREE.MeshPhongMaterial).isMeshPhongMaterial) {
    // Glow effects (flames, light pools on the ground) don't read in daylight AR: leave them out.
    if (m.blending === THREE.AdditiveBlending || (m.transparent && m.opacity < 0.3)) out = null;
    else {
      out = new THREE.MeshStandardMaterial({ color: any.color?.clone(), map: any.map ?? null, transparent: m.transparent, opacity: m.opacity, roughness: 0.8, metalness: 0, side: m.side });
      if ((m as THREE.MeshBasicMaterial).isMeshBasicMaterial) { (out as THREE.MeshStandardMaterial).emissive = any.color.clone().multiplyScalar(0.6); }
    }
  } else out = null;
  cache.set(m, out);
  return out;
}

/**
 * A copy of `src` ready for AR: every mesh baked into one flat group (instanced meshes split into plain meshes), in meters,
 * centred on its footprint and standing on the ground (y = 0). `src` itself isn't changed.
 */
export function arCopy(src: THREE.Object3D): THREE.Group {
  src.updateMatrixWorld(true);
  const inv = src.matrixWorld.clone().invert();
  const flat = new THREE.Group();
  const mats = new Map<THREE.Material, THREE.Material | null>();
  const add = (geo: THREE.BufferGeometry, mat: THREE.Material | THREE.Material[], m: THREE.Matrix4) => {
    const list = (Array.isArray(mat) ? mat : [mat]).map((x) => standard(x, mats));
    if (list.every((x) => !x)) return;
    const fallback = list.find(Boolean)!;
    const mesh = new THREE.Mesh(geo, Array.isArray(mat) ? list.map((x) => x ?? fallback) : fallback);
    m.decompose(mesh.position, mesh.quaternion, mesh.scale);
    flat.add(mesh);
  };
  const walk = (o: THREE.Object3D) => {
    if (!o.visible || SKIP.has(o.name)) return;
    if ((o as THREE.Line).isLine || (o as THREE.Points).isPoints || (o as THREE.Sprite).isSprite) return;
    const rel = inv.clone().multiply(o.matrixWorld);
    if ((o as THREE.InstancedMesh).isInstancedMesh) {
      const im = o as THREE.InstancedMesh, one = new THREE.Matrix4();
      for (let i = 0; i < im.count; i++) { im.getMatrixAt(i, one); add(im.geometry, im.material, rel.clone().multiply(one)); }
    } else if ((o as THREE.Mesh).isMesh) {
      const mesh = o as THREE.Mesh;
      if (mesh.geometry.attributes.position?.count) add(mesh.geometry, mesh.material, rel);
    }
    o.children.forEach(walk);
  };
  walk(src);
  // Stand it on the ground, centred where the camera puts it.
  const box = new THREE.Box3().setFromObject(flat);
  const out = new THREE.Group();
  if (!box.isEmpty()) {
    const c = box.getCenter(new THREE.Vector3());
    flat.position.set(-c.x, -box.min.y, -c.z);
  }
  out.add(flat);
  out.scale.setScalar(FT);
  return out;
}

/** The AR copy as a .usdz file. */
export async function toUsdz(model: THREE.Object3D) {
  const scene = new THREE.Scene();
  scene.add(model);
  scene.updateMatrixWorld(true); // the exporter reads each object's .matrix
  const buf = await new USDZExporter().parseAsync(scene, { quickLookCompatible: true, maxTextureSize: 1024 });
  return new Uint8Array(buf);
}

function base64(bytes: Uint8Array) {
  let s = "";
  for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(s);
}

export type ArResult = "shown" | "update-app" | "unsupported";

/** Builds the file and opens AR. `name` is the file name the customer sees in Quick Look ("Pergola"). */
export async function openInYard(src: THREE.Object3D, name: string): Promise<ArResult> {
  const native = inNativeApp();
  if (native && !Capacitor.isPluginAvailable("ARView")) return "update-app";
  if (!native && !arAvailable()) return "unsupported";
  const bytes = await toUsdz(arCopy(src));
  const file = `${name.replace(/[^\w -]+/g, "").trim() || "Design"}.usdz`;
  if (native) {
    await ARView.show({ data: base64(bytes), name: file });
    return "shown";
  }
  const url = URL.createObjectURL(new Blob([bytes.buffer as ArrayBuffer], { type: "model/vnd.usdz+zip" }));
  const a = document.createElement("a");
  a.rel = "ar";
  // Keep it real size: no pinching it bigger or smaller.
  a.href = `${url}#allowsContentScaling=0`;
  a.appendChild(document.createElement("img")); // Safari only opens AR from a link with a picture in it
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
  return "shown";
}
