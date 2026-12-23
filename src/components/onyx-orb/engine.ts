/**
 * Onyx orb engine: the whole living orb, drawn in real time with three.js (already used by the pergola, BBQ and yard
 * designers). No React in here, so it can sit behind any screen; use <OnyxOrb> from ./onyx-orb in React.
 *
 * How it moves: every state is a set of target numbers (LOOKS). Each frame the live numbers glide toward the current
 * state's targets, and all motion runs off clocks that only ever move forward at a changing pace. So switching states,
 * even halfway through another switch, never jumps.
 */
import * as THREE from "three";
import { EffectComposer } from "three/examples/jsm/postprocessing/EffectComposer.js";
import { RenderPass } from "three/examples/jsm/postprocessing/RenderPass.js";
import { UnrealBloomPass } from "three/examples/jsm/postprocessing/UnrealBloomPass.js";
import { ShaderPass } from "three/examples/jsm/postprocessing/ShaderPass.js";
import { ORB_COLORS, ORB_ONE_SHOT, type OrbQuality, type OrbQualitySetting, type OrbState } from "./tokens";
import * as GL from "./shaders";

/** Returns how loud the voice or microphone is right now, 0 to 1. Read once per frame. */
export type AmplitudeSource = () => number;

export type OrbEngineOptions = {
  logoUrl?: string;
  quality?: OrbQualitySetting;
  reducedMotion?: boolean;
  /** Let the page behind show through instead of painting black. */
  transparent?: boolean;
  /** Bigger = the orb fills more of its box. 1 fits the outer rings. */
  zoom?: number;
  /** Pixels at the bottom kept for controls: the orb centers itself in the space above, its light still fills the box. */
  bottomSpace?: number;
  /** Complete and Error finish on their own; this says when the orb is back to idle. */
  onSettled?: (from: OrbState) => void;
  onStats?: (s: { fps: number; quality: OrbQuality }) => void;
};

type Look = {
  pace: number; // how fast everything turns
  spread: number; // how far the rings open
  ring: number; // ring brightness
  core: number; // inner light
  turb: number; // how restless the energy is
  flow: number; // speed of current along the rings and inside the glass
  converge: number; // particles falling in
  outflow: number; // particles and streams thrown out
  amp: number; // how strongly sound moves it
  dust: number; // particle brightness
  breath: number; // size of the breathing
  logo: number;
};
const LOOKS: Record<OrbState, Look> = {
  idle: { pace: 0.55, spread: 1, ring: 0.8, core: 0.85, turb: 1, flow: 0.8, converge: 0, outflow: 0, amp: 0, dust: 0.8, breath: 1, logo: 0.92 },
  listening: { pace: 0.75, spread: 1.16, ring: 1, core: 0.9, turb: 1.1, flow: 1.1, converge: 0, outflow: 0, amp: 0.95, dust: 1, breath: 0.5, logo: 0.95 },
  thinking: { pace: 1.9, spread: 0.92, ring: 1.15, core: 1.25, turb: 1.7, flow: 3, converge: 1, outflow: 0, amp: 0, dust: 1.2, breath: 0.6, logo: 0.8 },
  speaking: { pace: 0.95, spread: 1.05, ring: 1, core: 1, turb: 1.2, flow: 1.7, converge: 0, outflow: 0, amp: 1.25, dust: 1.05, breath: 0.35, logo: 1 },
  executing: { pace: 1.35, spread: 1.1, ring: 1.1, core: 1.15, turb: 1.3, flow: 2.6, converge: 0, outflow: 1, amp: 0, dust: 1.2, breath: 0.6, logo: 0.92 },
  complete: { pace: 0.7, spread: 1.05, ring: 1.05, core: 1.05, turb: 0.8, flow: 1.1, converge: 0, outflow: 0, amp: 0, dust: 1.1, breath: 0.8, logo: 1 },
  error: { pace: 0.3, spread: 0.95, ring: 0.75, core: 0.75, turb: 0.7, flow: 0.6, converge: 0, outflow: 0, amp: 0, dust: 0.7, breath: 0.4, logo: 0.75 },
};

type Tier = { dpr: number; steps: number; dust: number; seg: number; strands: number; streams: number; sparks: number; motes: number; bloom: number; msaa: number };
const TIERS: Record<OrbQuality, Tier> = {
  high: { dpr: 2, steps: 22, dust: 2600, seg: 220, strands: 1, streams: 64, sparks: 1500, motes: 900, bloom: 0.5, msaa: 4 },
  balanced: { dpr: 1.5, steps: 14, dust: 1500, seg: 160, strands: 0.75, streams: 44, sparks: 900, motes: 620, bloom: 0.4, msaa: 2 },
  light: { dpr: 1, steps: 8, dust: 700, seg: 110, strands: 0.5, streams: 26, sparks: 420, motes: 360, bloom: 0.3, msaa: 0 },
};
const DOWN: Partial<Record<OrbQuality, OrbQuality>> = { high: "balanced", balanced: "light" };

/** Rings from the inside out: radius, tilt x, tilt z, spin direction, strands, place in the color wheel, pixel size, brightness. */
const RINGS = [
  [1.26, 1.05, 0.35, 1, 6, 0.0, 0.0095, 0.95],
  [1.38, 0.52, -0.7, -1, 6, 0.36, 0.01, 0.95],
  [1.6, 0.8, 0.9, 1, 8, 0.14, 0.0115, 1],
  [1.74, 0.62, 0.95, -1, 7, 0.5, 0.0105, 0.9],
  [1.92, 1.22, 0.12, 1, 6, 0.24, 0.011, 0.8],
  [2.12, 0.85, 1.35, -1, 5, 0.44, 0.0095, 0.65],
] as const;

const ADD = { transparent: true, depthWrite: false, depthTest: true, blending: THREE.CustomBlending, blendEquation: THREE.AddEquation, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor, side: THREE.DoubleSide } as const;
const clamp = (v: number, a = 0, b = 1) => Math.min(b, Math.max(a, v));
/** Same speed of easing at 30, 60 or 120 frames a second. */
const glide = (v: number, to: number, rate: number, dt: number) => v + (to - v) * (1 - Math.exp(-rate * dt));
/** Seeded, so the orb is the same orb every time. */
function rng(seed: number) { let s = seed >>> 0; return () => { s = (Math.imul(s, 1664525) + 1013904223) >>> 0; return s / 4294967296; }; }

/** What this device can probably handle; "auto" then corrects itself from real frame times. */
export function guessQuality(): OrbQuality {
  if (typeof navigator === "undefined") return "balanced";
  const cores = navigator.hardwareConcurrency || 4;
  const mem = (navigator as Navigator & { deviceMemory?: number }).deviceMemory ?? 8;
  if (cores <= 2 || mem <= 2) return "light";
  const touch = window.matchMedia?.("(pointer: coarse)").matches;
  return touch || cores <= 4 ? "balanced" : "high";
}

type Wave = { r: number; s: number; w: number; v: number; life: number; age: number; color: THREE.Color; wait: number };

export class OnyxOrbEngine {
  state: OrbState = "idle";
  quality: OrbQuality;
  private auto: boolean;
  private renderer: THREE.WebGLRenderer;
  private scene = new THREE.Scene();
  private camera = new THREE.PerspectiveCamera(32, 1, 0.1, 40);
  private composer: EffectComposer | null = null;
  private bloom: UnrealBloomPass | null = null;
  private final: ShaderPass | null = null;
  private world = new THREE.Group();
  private core!: THREE.Mesh;
  private logo!: THREE.Mesh;
  private flat = new THREE.Group(); // always faces the viewer
  private trash: { dispose(): void }[] = [];
  private logoTex: THREE.Texture;
  private u: Record<string, THREE.IUniform>;
  private look: Look = { ...LOOKS.idle };
  private amplitude: AmplitudeSource | null = null;
  private level = 0;
  private hist = new Float32Array(32);
  private histClock = 0;
  private waves: Wave[] = [];
  private tint = new THREE.Color(ORB_COLORS.green);
  private tintAmt = 0;
  private stateAge = 0;
  private nextTask = 0;
  /** While true, Executing sends its own steady rhythm; turn off when real tasks call pulse(). */
  autoTasks = true;
  private reduced: boolean;
  private zoom: number;
  private bottom: number;
  private raf = 0;
  private last = 0;
  private visible = true;
  private onScreen = true;
  private dead = false;
  private w = 0; private h = 0; private dpr = 1;
  private look2d = new THREE.Vector2(); private aim = new THREE.Vector2();
  private frames = 0; private frameTime = 0; private slow = 0; private warm = 0;
  private dir = { right: new THREE.Vector3(1, 0, 0), up: new THREE.Vector3(0, 1, 0) };

  constructor(private canvas: HTMLCanvasElement, private opts: OrbEngineOptions = {}) {
    this.auto = (opts.quality ?? "auto") === "auto";
    this.quality = opts.quality && opts.quality !== "auto" ? opts.quality : guessQuality();
    this.reduced = !!opts.reducedMotion;
    this.zoom = opts.zoom ?? 1;
    this.bottom = opts.bottomSpace ?? 0;
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: false, alpha: !!opts.transparent, powerPreference: "high-performance", stencil: false });
    this.renderer.setClearColor(0x000000, opts.transparent ? 0 : 1);
    this.renderer.outputColorSpace = THREE.LinearSRGBColorSpace; // the last pass does its own color finish
    const col = (c: string) => ({ value: new THREE.Color(c) });
    this.u = {
      uCyan: col(ORB_COLORS.cyan), uBlue: col(ORB_COLORS.blue), uViolet: col(ORB_COLORS.violet), uPink: col(ORB_COLORS.pink),
      uTint: { value: this.tint }, uTintAmt: { value: 0 }, uTime: { value: 0 }, uPhase: { value: 40 }, uFlow: { value: 20 },
      uAmp: { value: 0 }, uEnergy: { value: 1 }, uHist: { value: this.hist },
      uWave: { value: Array.from({ length: 4 }, () => new THREE.Vector4(-9, 0, 0.2, 0)) },
      uWaveCol: { value: Array.from({ length: 4 }, () => new THREE.Color()) },
      uSpread: { value: 1 }, uTurb: { value: 1 }, uRingGlow: { value: 1 }, uCore: { value: 1 }, uPx: { value: 0.001 }, uPxScale: { value: 1000 },
      uConverge: { value: 0 }, uOutflow: { value: 0 }, uInPhase: { value: 0 }, uOutPhase: { value: 0 }, uTilt: { value: 0.5 }, uPixel: { value: 1 }, uSparkle: { value: 1 },
      uRight: { value: this.dir.right }, uUp: { value: this.dir.up }, uInv: { value: new THREE.Matrix4() }, uRadius: { value: 1 },
      uShow: { value: 0 }, uLight: { value: 1 }, uMap: { value: null },
    };
    this.logoTex = new THREE.TextureLoader().load(opts.logoUrl ?? "/ryze-logo.png", (t) => { this.u.uMap.value = t; this.logoReady = true; if (!this.raf) this.renderOnce(); });
    this.logoTex.colorSpace = THREE.SRGBColorSpace;
    this.logoTex.anisotropy = 8;
    this.scene.add(this.world, this.flat);
    this.build();
    canvas.addEventListener("webglcontextlost", this.lost);
    canvas.addEventListener("webglcontextrestored", this.restored);
    document.addEventListener("visibilitychange", this.onVisibility);
  }
  private logoReady = false;

  // ───────── Controls ─────────
  setState(s: OrbState) {
    // Setting complete or error again replays its pulse; other states just carry on.
    if (s === this.state && !ORB_ONE_SHOT[s]) return;
    this.state = s; this.stateAge = 0; this.nextTask = 0.15;
    if (s === "complete") { this.tint.set(ORB_COLORS.green); this.wave(ORB_COLORS.green, 1); this.wave(ORB_COLORS.green, 0.6, 0.28); }
    if (s === "error") { this.tint.set(ORB_COLORS.red); this.wave(ORB_COLORS.red, 0.6, 0.05, 0.62); this.wave(ORB_COLORS.red, 0.4, 0.75, 0.62); }
    if (!this.raf) this.renderOnce();
  }
  /** Sound level: pass a function that returns 0 to 1, or null for silence. */
  setAmplitude(a: AmplitudeSource | null) { this.amplitude = a; }
  /** One burst outward, for one real task being done. */
  pulse(color?: string) {
    const pick = [ORB_COLORS.cyan, ORB_COLORS.violet, ORB_COLORS.pink, ORB_COLORS.blue][Math.floor(this.u.uPhase.value * 7) % 4];
    this.wave(color ?? pick, 0.5);
  }
  setReducedMotion(on: boolean) { this.reduced = on; }
  setZoom(z: number) { this.zoom = z; this.fit(); }
  setBottomSpace(px: number) { this.bottom = px; this.fit(); }
  setQuality(q: OrbQualitySetting) {
    this.auto = q === "auto";
    const next = q === "auto" ? guessQuality() : q;
    this.slow = 0; this.warm = 0;
    if (next !== this.quality) { this.quality = next; this.rebuild(); }
  }
  /** Where the pointer is, -1 to 1 each way: the orb leans a little toward it. */
  lookAt(x: number, y: number) { this.aim.set(clamp(x, -1, 1), clamp(y, -1, 1)); }
  setOnScreen(on: boolean) { this.onScreen = on; this.wakeOrSleep(); }

  private wave(color: string, s: number, wait = 0, speed = 1) {
    if (this.waves.length >= 4) this.waves.shift();
    this.waves.push({ r: 0.9, s, w: 0.16, v: 2.9 * speed, life: 1.5 / speed, age: 0, color: new THREE.Color(color), wait });
  }

  // ───────── Build ─────────
  private keep<T extends { dispose(): void }>(t: T) { this.trash.push(t); return t; }
  private mat(vertexShader: string, fragmentShader: string, extra: THREE.ShaderMaterialParameters = {}) {
    return this.keep(new THREE.ShaderMaterial({ vertexShader, fragmentShader, uniforms: this.u, ...ADD, ...extra }));
  }
  private ribbon(seg: number) {
    const pos = new Float32Array((seg + 1) * 6), idx: number[] = [];
    for (let i = 0; i <= seg; i++) {
      pos.set([i / seg, -1, 0, i / seg, 1, 0], i * 6);
      if (i < seg) idx.push(i * 2, i * 2 + 1, i * 2 + 2, i * 2 + 1, i * 2 + 3, i * 2 + 2);
    }
    const g = this.keep(new THREE.InstancedBufferGeometry());
    g.setAttribute("position", new THREE.BufferAttribute(pos, 3));
    g.setIndex(idx);
    return g;
  }
  private add(parent: THREE.Object3D, o: THREE.Object3D, order: number) { o.renderOrder = order; o.frustumCulled = false; parent.add(o); return o; }

  private build() {
    const T = TIERS[this.quality], r = rng(343847);
    const attr = (g: THREE.InstancedBufferGeometry, name: string, data: number[], size: number) => g.setAttribute(name, new THREE.InstancedBufferAttribute(new Float32Array(data), size));

    // Corona and shock waves face the viewer.
    const quad = this.keep(new THREE.PlaneGeometry(9, 9));
    this.add(this.flat, new THREE.Mesh(quad, this.mat(GL.HALO_VERT, GL.HALO_FRAG, { depthTest: false })), 0);
    this.add(this.flat, new THREE.Mesh(quad, this.mat(GL.HALO_VERT, GL.WAVE_FRAG, { depthTest: false })), 8);

    // Core
    this.core = new THREE.Mesh(this.keep(new THREE.SphereGeometry(1, 96, 64)),
      this.mat(GL.CORE_VERT, GL.CORE_FRAG, { blending: THREE.NoBlending, transparent: true, depthWrite: true, side: THREE.FrontSide, defines: { STEPS: T.steps } }));
    this.add(this.world, this.core, 1);

    // Logo, floating inside the glass
    this.logo = new THREE.Mesh(this.keep(new THREE.PlaneGeometry(1, 1)),
      this.mat(GL.LOGO_VERT, GL.LOGO_FRAG, { blending: THREE.NormalBlending, depthTest: false }));
    this.add(this.flat, this.logo, 2);

    // Rings
    const g = this.ribbon(T.seg), a = new THREE.Vector3(), b = new THREE.Vector3();
    const ring: number[] = [], strand: number[] = [], hue: number[] = [];
    for (const [radius, tx, tz, spin, n, h, width, bright] of RINGS) {
      const count = Math.max(3, Math.round(n * T.strands));
      for (let i = 0; i < count; i++) {
        ring.push(radius, tx, tz, spin);
        const off = (i / (count - 1)) * 2 - 1 + (r() - 0.5) * 0.16;
        const lead = i === Math.floor(count / 2); // one strand per ring carries most of the light
        strand.push(r(), off, width * (lead ? 1.5 : 0.7 + r() * 0.4), bright * (lead ? 1.5 : 0.35 + r() * 0.45));
        hue.push(h);
      }
    }
    attr(g, "aRing", ring, 4); attr(g, "aStrand", strand, 4); attr(g, "aHue", hue, 1);
    g.instanceCount = hue.length;
    this.add(this.world, new THREE.Mesh(g, this.mat(GL.STRAND_VERT, GL.STRAND_FRAG)), 4);

    // Sparks riding the rings
    const kg = this.keep(new THREE.BufferGeometry()), k = { ring: [] as number[], strand: [] as number[], hue: [] as number[], seed: [] as number[] };
    for (let i = 0; i < T.sparks; i++) {
      const R = RINGS[i % RINGS.length], off = (r() + r() + r() - 1.5) * 1.6; // most hug the ring, a few stray
      k.ring.push(R[0], R[1], R[2], R[3]); k.strand.push(r(), off, 0, 1); k.hue.push(R[5]); k.seed.push(r(), r(), r(), r());
    }
    const buf = (d: number[], n: number) => new THREE.BufferAttribute(new Float32Array(d), n);
    kg.setAttribute("position", new THREE.BufferAttribute(new Float32Array(T.sparks * 3), 3));
    kg.setAttribute("aRing", buf(k.ring, 4)); kg.setAttribute("aStrand", buf(k.strand, 4)); kg.setAttribute("aHue", buf(k.hue, 1)); kg.setAttribute("aSeed", buf(k.seed, 4));
    this.add(this.world, new THREE.Points(kg, this.mat(GL.SPARK_VERT, GL.SPARK_FRAG)), 6);

    // Star field inside the glass (drawn over the core, under the logo)
    const mg = this.keep(new THREE.BufferGeometry()), mp: number[] = [], ms: number[] = [];
    for (let i = 0; i < T.motes; i++) {
      a.set(r() - 0.5, r() - 0.5, r() - 0.5).normalize().multiplyScalar(0.3 + 0.64 * Math.pow(r(), 0.45));
      mp.push(a.x, a.y, a.z); ms.push(r(), r(), r(), r());
    }
    mg.setAttribute("position", buf(mp, 3)); mg.setAttribute("aPos", buf(mp, 3)); mg.setAttribute("aSeed", buf(ms, 4));
    this.add(this.world, new THREE.Points(mg, this.mat(GL.MOTE_VERT, GL.MOTE_FRAG, { depthTest: false })), 1.5);

    // Paver ring
    const pg = this.ribbon(168);
    attr(pg, "aCourse", [0, 1], 1); pg.instanceCount = 2;
    this.add(this.world, new THREE.Mesh(pg, this.mat(GL.PAVER_VERT, GL.PAVER_FRAG)), 3);

    // Streams
    const sg = this.ribbon(40), dir: number[] = [], swirl: number[] = [];
    for (let i = 0; i < T.streams; i++) {
      // Evenly spread over the sphere, nudged so no pattern shows.
      const y = 1 - (2 * (i + 0.5)) / T.streams, rad = Math.sqrt(1 - y * y), th = i * 2.399963 + r() * 0.5;
      a.set(Math.cos(th) * rad, y, Math.sin(th) * rad).normalize();
      b.set(r() - 0.5, r() - 0.5, r() - 0.5).cross(a).normalize();
      dir.push(a.x, a.y, a.z, r()); swirl.push(b.x, b.y, b.z);
    }
    attr(sg, "aDir", dir, 4); attr(sg, "aSwirl", swirl, 3); sg.instanceCount = T.streams;
    this.add(this.world, new THREE.Mesh(sg, this.mat(GL.STREAM_VERT, GL.STREAM_FRAG)), 5);

    // Particles
    const dg = this.keep(new THREE.BufferGeometry()), seed = new Float32Array(T.dust * 4), axis = new Float32Array(T.dust * 4);
    for (let i = 0; i < T.dust; i++) {
      seed.set([r(), r(), r(), r()], i * 4);
      // Orbits lean toward flat, so the cloud reads as a galaxy rather than a ball.
      a.set((r() - 0.5) * 1.5, 0.35 + r(), (r() - 0.5) * 1.5).normalize();
      axis.set([a.x, a.y, a.z, 1.14 + Math.pow(r(), 1.5) * 2.1], i * 4);
    }
    dg.setAttribute("position", new THREE.BufferAttribute(new Float32Array(T.dust * 3), 3));
    dg.setAttribute("aSeed", new THREE.BufferAttribute(seed, 4));
    dg.setAttribute("aAxis", new THREE.BufferAttribute(axis, 4));
    this.add(this.world, new THREE.Points(dg, this.mat(GL.DUST_VERT, GL.DUST_FRAG)), 6);

    // Glow and finish
    const target = this.keep(new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, samples: T.msaa }));
    const composer = this.composer = new EffectComposer(this.renderer, target);
    composer.addPass(new RenderPass(this.scene, this.camera));
    this.bloom = new UnrealBloomPass(new THREE.Vector2(4, 4), 0.2, 0.3, 0.1);
    composer.addPass(this.bloom);
    this.final = new ShaderPass(new THREE.ShaderMaterial({
      uniforms: { tDiffuse: { value: null }, uGrain: { value: 0.012 }, uSeed: { value: 0 }, uAlpha: { value: this.opts.transparent ? 1 : 0 }, uVignette: { value: this.opts.transparent ? 0 : 0.55 } },
      vertexShader: `varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }`, fragmentShader: GL.FINAL_FRAG,
    }));
    composer.addPass(this.final);
  }
  private clear() {
    this.world.clear(); this.flat.clear();
    this.trash.forEach((t) => t.dispose()); this.trash = [];
    this.bloom?.dispose(); this.final?.material.dispose(); this.final?.dispose(); this.composer?.dispose();
    this.composer = null; this.bloom = null; this.final = null;
  }
  private rebuild() { this.clear(); this.build(); this.resize(this.w, this.h); if (!this.raf) this.renderOnce(); }

  // ───────── Size ─────────
  resize(w: number, h: number) {
    this.w = w; this.h = h;
    if (!w || !h || !this.composer) return;
    const T = TIERS[this.quality];
    // Also capped by total pixels, so a 5K monitor or a big iPad doesn't cook itself.
    const most = this.quality === "high" ? 4.2e6 : this.quality === "balanced" ? 2.2e6 : 1e6;
    this.dpr = Math.min(window.devicePixelRatio || 1, T.dpr, Math.sqrt(most / (w * h)));
    this.renderer.setPixelRatio(this.dpr);
    this.renderer.setSize(w, h, false);
    this.composer.setPixelRatio(this.dpr);
    this.composer.setSize(w, h);
    this.bloom!.setSize(w * this.dpr * T.bloom * 2, h * this.dpr * T.bloom * 2); // the pass halves this again itself
    this.fit();
    if (!this.raf) this.renderOnce();
  }
  private fit() {
    if (!this.w || !this.h) return;
    const cam = this.camera; cam.aspect = this.w / this.h;
    // Full height shows the outer ring; on a tall phone the rings run a little past the sides, which feels bigger.
    const half = Math.tan(THREE.MathUtils.degToRad(cam.fov / 2));
    const room = Math.max(0.4, 1 - this.bottom / this.h);
    const byHeight = 2.62 / (half * room), byWidth = 2.05 / (half * cam.aspect);
    cam.position.set(0, 0, Math.max(byHeight, byWidth) / this.zoom);
    if (this.bottom) cam.setViewOffset(this.w, this.h, 0, (this.h * (1 - room)) / 2, this.w, this.h); else cam.clearViewOffset();
    cam.updateProjectionMatrix();
    this.u.uPx.value = (2 * half) / (this.h * this.dpr);
    this.u.uPxScale.value = (this.h * this.dpr) / (2 * half);
  }

  // ───────── Every frame ─────────
  private step(dt: number) {
    const u = this.u, calm = this.reduced;
    this.stateAge += dt;
    const life = ORB_ONE_SHOT[this.state];
    if (life && this.stateAge > life) { const from = this.state; this.state = "idle"; this.stateAge = 0; this.opts.onSettled?.(from); }

    // Glide every number toward this state's look.
    const to = LOOKS[this.state], L = this.look;
    for (const k of Object.keys(L) as (keyof Look)[]) L[k] = glide(L[k], to[k], k === "converge" || k === "outflow" ? 1.9 : k === "amp" ? 5 : 2.4, dt);

    // Sound: quick to rise, slower to fall, like a good level meter.
    let raw = 0;
    if (this.amplitude && (this.state === "listening" || this.state === "speaking")) { raw = this.amplitude(); raw = Number.isFinite(raw) ? clamp(raw) : 0; }
    this.level = glide(this.level, raw, raw > this.level ? 26 : 9, dt);
    this.histClock += dt;
    const gap = 1 / 50;
    while (this.histClock > gap) { this.histClock -= gap; this.hist.copyWithin(1, 0, 31); }
    // With reduced motion, sound changes brightness everywhere at once instead of sending ripples out.
    if (calm) this.hist.fill(this.level * 0.45); else this.hist[0] = this.level;

    // Clocks only move forward; the pace changes, so nothing jumps.
    const pace = calm ? 0.12 : 1;
    u.uTime.value += dt;
    u.uSparkle.value = calm ? 0.25 : 1; // slow twinkle, never a flicker
    u.uPhase.value += dt * L.pace * pace;
    u.uFlow.value += dt * L.flow * pace * (1 + this.level * L.amp * 0.8);
    u.uInPhase.value += dt * 0.85 * L.pace * 0.6 * pace;
    u.uOutPhase.value += dt * 0.95 * pace;

    // Breathing: two slow waves that never quite line up, so it doesn't feel mechanical.
    const t = u.uTime.value;
    const breath = (Math.sin(t * 1.15) * 0.65 + Math.sin(t * 0.71 + 1.3) * 0.35) * L.breath;

    // Green and red color: comes up fast, holds, then lets go before the state ends.
    let want = 0;
    if (this.state === "complete") want = this.stateAge < 1.15 ? 0.8 : 0;
    if (this.state === "error") want = calm ? (this.stateAge < 1.9 ? 0.7 : 0) : this.stateAge < 2 ? 0.55 + 0.4 * Math.pow(Math.max(0, Math.sin(this.stateAge * 4.5)), 2) : 0;
    this.tintAmt = glide(this.tintAmt, want, want > this.tintAmt ? 7 : 2.3, dt);

    // Executing keeps a rhythm of bursts until real tasks drive it.
    if (this.state === "executing" && this.autoTasks && !calm) {
      this.nextTask -= dt;
      if (this.nextTask <= 0) { this.pulse(); this.nextTask = 1.15 + ((u.uPhase.value * 13) % 1) * 0.7; }
    }
    this.waves = this.waves.filter((w) => w.age < w.life);
    for (let i = 0; i < 4; i++) {
      const w = this.waves[i], v = u.uWave.value[i] as THREE.Vector4;
      if (!w) { v.set(-9, 0, 0.2, 0); continue; }
      if (w.wait > 0) { w.wait -= dt; v.set(-9, 0, 0.2, 0); continue; }
      w.age += dt;
      const k = Math.min(1, w.age / w.life); // past 1 the powers below aren't numbers, and one bad pixel blacks out the glow
      w.r = 0.92 + w.v * (1 - Math.pow(1 - k, 1.7)) * w.life * 0.72;
      (u.uWaveCol.value[i] as THREE.Color).copy(w.color);
      // Reduced motion: no travelling wave, the color change alone tells the story.
      v.set(w.r, calm ? 0 : w.s * Math.pow(1 - k, 1.6) * Math.min(1, w.age * 9), w.w + k * 0.12, 0);
    }

    // The orb leans gently toward the pointer and sways on its own.
    this.look2d.lerp(this.aim, 1 - Math.exp(-2.5 * dt));
    const swayX = calm ? 0 : Math.sin(t * 0.31) * 0.05 + this.look2d.y * 0.10, swayY = calm ? 0 : Math.sin(t * 0.23 + 1) * 0.09 + this.look2d.x * 0.16;
    this.world.rotation.set(swayX, swayY, 0);
    this.logo.rotation.set(swayX * 1.3, swayY * 1.3, 0);

    const beat = this.level * L.amp;
    const scale = 1 + (calm ? 0 : breath * 0.012 + beat * 0.045);
    this.core.scale.setScalar(scale);
    const size = 1.0 * scale; this.logo.scale.set(size, size, 1);
    this.world.updateMatrixWorld(true);
    (u.uInv.value as THREE.Matrix4).copy(this.core.matrixWorld).invert();
    // The core's shading needs screen right and up in its own space.
    const inv = this.world.quaternion.clone().invert();
    this.dir.right.set(1, 0, 0).applyQuaternion(inv); this.dir.up.set(0, 1, 0).applyQuaternion(inv);

    u.uRadius.value = scale * 1.012;
    u.uSpread.value = calm ? 1 + (L.spread - 1) * 0.3 : L.spread + breath * 0.012;
    u.uTurb.value = L.turb; u.uRingGlow.value = L.ring * (1 + breath * 0.07);
    u.uCore.value = L.core * (1 + breath * 0.13); u.uEnergy.value = L.dust;
    u.uConverge.value = calm ? 0 : L.converge; u.uOutflow.value = calm ? 0 : L.outflow;
    u.uAmp.value = L.amp * 0.8; u.uTintAmt.value = this.tintAmt;
    u.uShow.value = glide(u.uShow.value, this.logoReady ? 0.97 : 0, 2, dt);
    u.uLight.value = L.logo * (0.94 + breath * 0.04 + beat * 0.2) * 1.12;
    if (this.final) (this.final.uniforms as Record<string, THREE.IUniform>).uSeed.value = calm ? 1 : (t * 7.13) % 10;
  }
  private draw() { this.composer?.render(); }

  private frame = (now: number) => {
    this.raf = requestAnimationFrame(this.frame);
    const gap = (now - this.last) / 1000;
    this.last = now;
    this.step(Math.min(gap, 0.05));
    if (this.w && this.h) this.draw();
    this.measure(gap);
  };
  private measure(gap: number) {
    if (gap > 0.5) return; // came back from another tab
    this.frames++; this.frameTime += gap;
    if (this.frameTime < 1) return;
    const fps = this.frames / this.frameTime;
    this.frames = 0; this.frameTime = 0;
    this.opts.onStats?.({ fps: Math.round(fps), quality: this.quality });
    // Auto: the first second is warm-up; three slow seconds running step the quality down once.
    if (++this.warm < 2) return;
    this.slow = fps < 48 ? this.slow + 1 : 0;
    const next = DOWN[this.quality];
    if (this.auto && this.slow >= 3 && next) { this.quality = next; this.slow = 0; this.warm = 0; this.rebuild(); }
  }
  start() { this.wakeOrSleep(); }
  private wakeOrSleep() {
    const run = !this.dead && this.visible && this.onScreen;
    if (run && !this.raf) { this.last = performance.now(); this.raf = requestAnimationFrame(this.frame); }
    if (!run && this.raf) { cancelAnimationFrame(this.raf); this.raf = 0; }
  }
  /** Moves time on by hand and draws one frame: still pictures and tests. */
  advance(seconds: number, fps = 30) {
    for (let i = 0; i < Math.round(seconds * fps); i++) this.step(1 / fps);
    this.renderOnce();
  }
  stop() { if (this.raf) cancelAnimationFrame(this.raf); this.raf = 0; }
  private renderOnce() { if (this.w && this.h && !this.dead) this.draw(); }

  // The phone can take the graphics chip away (memory, app switch); pick up where we left off.
  private lost = (e: Event) => { e.preventDefault(); this.stop(); };
  private restored = () => { this.rebuild(); this.wakeOrSleep(); };
  private onVisibility = () => { this.visible = document.visibilityState !== "hidden"; this.wakeOrSleep(); };

  dispose() {
    this.dead = true; this.stop();
    this.canvas.removeEventListener("webglcontextlost", this.lost);
    this.canvas.removeEventListener("webglcontextrestored", this.restored);
    document.removeEventListener("visibilitychange", this.onVisibility);
    this.clear(); this.logoTex.dispose(); this.renderer.dispose();
  }
}
