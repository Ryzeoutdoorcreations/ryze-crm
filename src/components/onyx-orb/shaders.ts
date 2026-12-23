/** GLSL for the Onyx orb. Everything is drawn live from math: no images except the logo, no video. */

/** Shared by every material: colors, the voice history that travels outward, and the shock waves. */
export const COMMON = /* glsl */ `
#define TAU 6.28318530718
#define WAVES 4
#define HIST 32
uniform vec3 uCyan, uBlue, uViolet, uPink, uTint;
uniform float uTintAmt, uTime, uPhase, uAmp, uEnergy;
uniform float uHist[HIST];
uniform vec4 uWave[WAVES];   // radius, strength, thickness, unused
uniform vec3 uWaveCol[WAVES];

// Cyan, blue, violet, pink and back round, like the logo's outer ring.
vec3 palette(float h) {
  h = fract(h) * 6.0;
  vec3 c = mix(uCyan, uBlue, smoothstep(0.0, 1.0, h));
  c = mix(c, uViolet, smoothstep(1.0, 2.1, h));
  c = mix(c, uPink, smoothstep(2.1, 3.2, h));
  c = mix(c, uViolet, smoothstep(4.0, 5.0, h));
  c = mix(c, uCyan, smoothstep(5.0, 6.0, h));
  return c;
}
// Green / red pulses recolor the energy but keep a little of its own light and dark.
vec3 tinted(vec3 c) {
  float l = dot(c, vec3(0.35, 0.45, 0.2));
  return mix(c, uTint * (0.45 + l * 0.95), uTintAmt);
}
// How loud the voice was when the energy now at radius r left the core.
float voiceAt(float r) {
  float i = clamp((r - 1.0) * 11.0, 0.0, float(HIST) - 2.0);
  int k = int(i);
  return mix(uHist[k], uHist[k + 1], fract(i));
}
// Light picked up as a shock wave passes radius r.
vec3 waveLight(float r) {
  vec3 c = vec3(0.0);
  for (int i = 0; i < WAVES; i++) {
    float d = (r - uWave[i].x) / uWave[i].z;
    c += uWaveCol[i] * uWave[i].y * exp(-d * d);
  }
  return c;
}
`;

/** Point in a slowly turning, slightly wobbling orbit: used by the rings. */
const ORBIT = /* glsl */ `
mat3 rotX(float a) { float s = sin(a), c = cos(a); return mat3(1.,0.,0., 0.,c,s, 0.,-s,c); }
mat3 rotY(float a) { float s = sin(a), c = cos(a); return mat3(c,0.,-s, 0.,1.,0., s,0.,c); }
mat3 rotZ(float a) { float s = sin(a), c = cos(a); return mat3(c,s,0., -s,c,0., 0.,0.,1.); }
`;

/** Where a strand is at a given angle. Shared by the strands and the sparks that ride along with them. */
const RING_PATH = /* glsl */ `
vec3 at(float ang) {
  float seed = aStrand.x, off = aStrand.y;
  float r0 = aRing.x * (1.0 + (uSpread - 1.0) * (0.55 + 0.45 * aRing.x / 2.0));
  float t = uPhase;
  // Whole numbers of waves round the ring, so the ends always meet.
  float w1 = sin(ang * 3.0 + t * 0.9 + seed * 17.0 + off * 2.0);
  float w2 = sin(ang * 5.0 - t * 1.3 + seed * 41.0);
  float w3 = sin(ang * 2.0 + t * 0.5 + aHue * 20.0);
  float voice = voiceAt(r0) * uAmp;
  float open = 0.45 + 0.55 * sin(ang + aHue * 30.0 + t * 0.35); // bundles pinch together and fan out
  float r = r0 + off * (0.03 + 0.085 * open) + (w1 * 0.018 + w2 * 0.01) * uTurb;
  r += voice * (0.07 + 0.045 * sin(ang * 6.0 + aHue * 9.0 + seed * 1.5 - t * 2.0) + 0.018 * sin(ang * 13.0 + t * 3.0 + seed * 3.0));
  float y = (w2 * 0.026 + w3 * 0.03) * uTurb + off * 0.055 * (1.0 - open) + voice * 0.05 * sin(ang * 5.0 + t * 2.5 + seed * 2.5);
  for (int i = 0; i < WAVES; i++) {
    float d = (r0 - uWave[i].x) / uWave[i].z;
    r += 0.09 * uWave[i].y * exp(-d * d);
  }
  vec3 p = vec3(cos(ang) * r, y, sin(ang) * r);
  // Tipped toward the viewer first, then turned like a wheel: a ring can never end up edge-on as a flat line.
  return rotZ(aRing.z + t * 0.075 * aRing.w) * rotX(aRing.y + 0.13 * sin(t * 0.17 + aHue * 7.0)) * p;
}
`;

/**
 * Energy strands. Each instance is one thin ribbon that always faces the camera. Dozens of them make up a ring, and
 * each wanders on its own, so a ring looks like flowing current instead of a drawn circle. Along its length a ribbon is cut
 * into tiny square light pixels that glitter one by one (David 2026-12-23: "a little more pixelated and sparkly").
 */
export const STRAND_VERT = /* glsl */ `
${COMMON}
${ORBIT}
attribute vec4 aRing;    // radius, tilt x, tilt z, spin
attribute vec4 aStrand;  // seed, offset across the ring (-1..1), width, brightness
attribute float aHue;
uniform float uSpread, uTurb, uFlow, uPx, uConverge;
varying float vSide, vAngle, vSeed, vHue, vR, vBright, vNear, vCells;

${RING_PATH}
void main() {
  float ang = position.x * TAU;
  vec4 a = modelViewMatrix * vec4(at(ang), 1.0);
  vec4 b = modelViewMatrix * vec4(at(ang + 0.012), 1.0);
  vec3 tang = normalize(b.xyz - a.xyz);
  vec3 side = normalize(cross(tang, normalize(-a.xyz)));
  float want = aStrand.z;
  float least = uPx * -a.z * 1.4;             // never thinner than a pixel or so: no shimmer on phones
  float w = max(want, least);
  a.xyz += side * position.y * w;
  vBright = aStrand.w * want / w;
  vSide = position.y; vAngle = ang; vSeed = aStrand.x; vHue = aHue; vR = aRing.x * uSpread;
  float c = length((modelViewMatrix * vec4(0., 0., 0., 1.)).xyz);
  vNear = clamp((c + a.z) / 2.6, -1.0, 1.0);  // +1 nearest the viewer
  vCells = floor(aRing.x * TAU / (want * 2.3));   // square pixels round this ring
  gl_Position = projectionMatrix * a;
}
`;

export const STRAND_FRAG = /* glsl */ `
${COMMON}
uniform float uRingGlow, uFlow, uPixel, uSparkle;
varying float vSide, vAngle, vSeed, vHue, vR, vBright, vNear, vCells;
float hash(vec2 p) { return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
void main() {
  // The light pixel this spot belongs to. Light is worked out once per pixel, so it steps along instead of smearing.
  float x = vAngle / TAU * vCells, cell = floor(x);
  float a = mix(vAngle, (cell + 0.5) / vCells * TAU, uPixel);
  vec2 q = abs(vec2(fract(x) - 0.5, vSide * 0.5));
  float fw = min(fwidth(x), 0.5);
  float square = smoothstep(0.42 + fw, 0.42 - fw, q.x) * smoothstep(0.5, 0.40, q.y);
  float line = exp(-vSide * vSide * 26.0);                    // a fine thread keeps the ring whole
  float rnd = hash(vec2(cell, floor(vSeed * 997.0)));
  float glitter = 0.5 + 0.5 * sin(uTime * (1.2 + 4.5 * rnd) * uSparkle + rnd * 300.0);
  float lit = 0.18 + 0.82 * rnd * rnd;
  float flash = pow(glitter, 18.0) * step(0.62, fract(rnd * 57.0));
  float body = mix(exp(-vSide * vSide * 5.0) * (1.0 - vSide * vSide), line * 0.42 + square * (lit + flash * 3.2), uPixel);
  // Current running along the strand: a long soft swell plus short bright packets, each strand at its own pace.
  float dir = vSeed > 0.86 ? -1.0 : 1.0;
  float swell = 0.5 + 0.5 * sin(a * 2.0 - uFlow * 0.8 * dir + vSeed * 12.0 + vHue * 9.0);
  float packet = pow(0.5 + 0.5 * sin(a - uFlow * (0.7 + vSeed * 0.8) * dir + vSeed * 40.0), 26.0);
  float fine = 0.75 + 0.25 * sin(a * 23.0 + vSeed * 90.0 - uFlow * 2.0);
  vec3 col = palette(vHue + a / TAU + uPhase * 0.018 + vSeed * 0.10);
  float light = (0.10 + 0.75 * swell * swell) * fine + packet * 2.6;
  light *= uRingGlow * (1.0 + 2.2 * voiceAt(vR) * uAmp);
  light *= 0.42 + 0.58 * smoothstep(-0.9, 0.8, vNear);     // the far side sits back in the dark
  vec3 c = tinted(col) * light + mix(vec3(1.0), col, 0.5) * packet * uRingGlow * 0.55 * (1.0 - uTintAmt);
  c += waveLight(vR) * 1.3;
  gl_FragColor = vec4(c * body * vBright, 1.0);
}
`;

/**
 * The paver ring: the arch of paver blocks from the Ryze logo, turned into a gyroscope band. Two courses laid in running
 * bond; blocks light up with the voice and as tasks go out.
 */
export const PAVER_VERT = /* glsl */ `
${COMMON}
${ORBIT}
attribute float aCourse;
uniform float uSpread, uTilt;
varying vec2 vUv2; varying float vCourse, vNear;
void main() {
  float ang = position.x * TAU;
  float r = 1.46 * (1.0 + (uSpread - 1.0) * 0.8) + voiceAt(1.4) * uAmp * 0.05;
  float h = (aCourse - 0.5) * 0.088 + position.y * 0.04;
  // Wide side faces out, so it reads as a solid band when it turns edge-on.
  vec3 p = vec3(cos(ang) * r, h, sin(ang) * r);
  p = rotZ(0.42 + 0.08 * sin(uPhase * 0.19)) * rotX(uTilt + 0.10 * sin(uPhase * 0.23)) * rotY(uPhase * 0.16) * p;
  vec4 v = modelViewMatrix * vec4(p, 1.0);
  float c = length((modelViewMatrix * vec4(0., 0., 0., 1.)).xyz);
  vNear = clamp((c + v.z) / 1.6, -1.0, 1.0);
  vUv2 = vec2(position.x, position.y); vCourse = aCourse;
  gl_Position = projectionMatrix * v;
}
`;
export const PAVER_FRAG = /* glsl */ `
${COMMON}
uniform float uRingGlow, uOutflow;
varying vec2 vUv2; varying float vCourse, vNear;
float hash(float n) { return fract(sin(n * 91.345) * 47453.545); }
void main() {
  const float N = 56.0;
  float x = vUv2.x * N + vCourse * 0.5;
  float id = mod(floor(x), N) + vCourse * 100.0;
  vec2 q = abs(vec2(fract(x) - 0.5, vUv2.y * 0.5));
  vec2 fw = vec2(fwidth(x), fwidth(vUv2.y) * 0.5) + 0.0015;
  vec2 edge = vec2(0.43, 0.44);
  vec2 inn = smoothstep(edge + fw, edge - fw, q);
  float inside = inn.x * inn.y;
  vec2 cor = smoothstep(edge - vec2(0.05, 0.12) - fw, edge - vec2(0.05, 0.12) + fw, q);
  float rim = inside * max(cor.x, cor.y);
  float twinkle = pow(0.5 + 0.5 * sin(uPhase * (0.5 + hash(id)) * 1.7 + hash(id + 3.0) * TAU), 14.0);
  // Blocks fill like a level meter with the voice; while executing they fire at random.
  float meter = smoothstep(0.0, 0.25, voiceAt(1.0 + hash(id) * 1.2) * uAmp - hash(id + 9.0) * 0.55);
  float fire = uOutflow * step(0.72, hash(id + floor(uPhase * 1.6 + hash(id))));
  float fill = twinkle * 0.55 + meter * 0.95 + fire * 0.8;
  vec3 col = tinted(palette(vUv2.x * 1.0 + 0.08 + uPhase * 0.012));
  float sweep = pow(0.5 + 0.5 * sin(vUv2.x * TAU - uPhase * 0.9), 5.0);
  vec3 c = col * (rim * (0.32 + 1.1 * sweep) + inside * (0.025 + fill * 0.8));
  c = c * uRingGlow + waveLight(1.46) * inside * 0.8;
  c *= 0.22 + 0.78 * smoothstep(-0.7, 0.6, vNear);
  gl_FragColor = vec4(c * 0.85, 1.0);
}
`;

/** Curved filaments between the core and open space: in toward the core while thinking, outward while executing. */
export const STREAM_VERT = /* glsl */ `
${COMMON}
attribute vec4 aDir;    // unit direction, seed
attribute vec3 aSwirl;  // axis it curls round
uniform float uPx;
varying float vU, vSide, vSeed;
vec3 turn(vec3 v, vec3 k, float a) { return v * cos(a) + cross(k, v) * sin(a) + k * dot(k, v) * (1.0 - cos(a)); }
vec3 at(float u) {
  float r = mix(1.02, 3.5, u);
  float a = (1.0 - u) * (0.9 + aDir.w * 0.8) + sin(uPhase * 0.3 + aDir.w * 30.0) * 0.2 + u * u * 0.4 * sin(uPhase * 0.45 + aDir.w * 50.0);
  return turn(aDir.xyz, aSwirl, a) * r;
}
void main() {
  float u = position.x;
  vec4 a = modelViewMatrix * vec4(at(u), 1.0);
  vec4 b = modelViewMatrix * vec4(at(u + 0.01), 1.0);
  vec3 side = normalize(cross(normalize(b.xyz - a.xyz), normalize(-a.xyz)));
  float w = max(0.011, uPx * -a.z * 1.4);
  a.xyz += side * position.y * w;
  vU = u; vSide = position.y; vSeed = aDir.w;
  gl_Position = projectionMatrix * a;
}
`;
export const STREAM_FRAG = /* glsl */ `
${COMMON}
uniform float uConverge, uOutflow, uInPhase, uOutPhase;
varying float vU, vSide, vSeed;
float comet(float x, float len) { x = fract(x); return exp(-x * len) * smoothstep(0.0, 0.015, x); }
void main() {
  float body = exp(-vSide * vSide * 5.0) * (1.0 - vSide * vSide);
  float s = vSeed * 7.31;
  float outward = comet(uOutPhase * (0.55 + 0.35 * vSeed) + s - vU, 9.0) * uOutflow;
  float inward = comet(uInPhase * (0.55 + 0.35 * vSeed) + s + vU, 11.0) * uConverge * 0.6;
  float ends = smoothstep(0.0, 0.06, vU) * smoothstep(1.0, 0.55, vU);
  vec3 col = tinted(palette(vSeed * 0.62 + vU * 0.25));
  float faint = 0.035 * (uOutflow + uConverge);
  float bead = smoothstep(0.5, 0.36, abs(fract(vU * 130.0) - 0.5));
  vec3 c = (col * 2.0 + 0.12) * (outward + inward) * (0.25 + 0.9 * bead) + col * faint;
  gl_FragColor = vec4(c * body * ends, 1.0);
}
`;

/** Particles. Each has its own orbit, pace, size and twinkle; positions are worked out on the graphics chip. */
export const DUST_VERT = /* glsl */ `
${COMMON}
attribute vec4 aSeed;   // four random numbers
attribute vec4 aAxis;   // orbit axis, radius
uniform float uConverge, uOutflow, uInPhase, uOutPhase, uSpread, uPxScale;
varying vec3 vCol; varying float vSoft;
vec3 turn(vec3 v, vec3 k, float a) { return v * cos(a) + cross(k, v) * sin(a) + k * dot(k, v) * (1.0 - cos(a)); }
void main() {
  vec3 k = aAxis.xyz;
  vec3 ref = normalize(abs(k.y) < 0.9 ? cross(k, vec3(0., 1., 0.)) : cross(k, vec3(1., 0., 0.)));
  float r0 = aAxis.w * mix(1.0, uSpread, 0.7);
  float speed = (0.10 + 0.30 * aSeed.y) / pow(r0, 1.2) * (aSeed.x > 0.8 ? -1.0 : 1.0);
  float ang = aSeed.x * TAU + uPhase * speed;
  float bob = 0.07 * sin(uPhase * (0.4 + aSeed.z) + aSeed.w * TAU);
  vec3 drift = turn(ref, k, ang) * (r0 + bob) + k * 0.10 * sin(uPhase * 0.5 * (0.3 + aSeed.y) + aSeed.z * TAU);

  // Falling in: speeds up and winds tighter as it nears the core.
  float ci = fract(aSeed.z + uInPhase * (0.35 + 0.5 * aSeed.y));
  float ri = mix(r0 + 0.5, 0.98, pow(ci, 1.8));
  vec3 fall = turn(ref, k, ang + ci * ci * 3.6) * ri;
  // Thrown out: leaves fast, eases into the distance.
  float co = fract(aSeed.w + uOutPhase * (0.30 + 0.45 * aSeed.y));
  float ro = mix(1.0, r0 + 1.7, 1.0 - pow(1.0 - co, 1.7));
  vec3 fly = turn(ref, k, ang * 0.3 + aSeed.x * TAU + co * 0.8) * ro;

  float wi = uConverge * step(aSeed.x * 0.98, 0.86), wo = uOutflow * step(aSeed.y * 0.98, 0.72);
  wi = smoothstep(0.0, 1.0, wi); wo = smoothstep(0.0, 1.0, wo);
  vec3 p = mix(mix(drift, fall, wi), fly, wo);
  float r = length(p);
  float voice = voiceAt(r) * uAmp;
  p *= 1.0 + voice * 0.10;
  for (int i = 0; i < WAVES; i++) { float d = (r - uWave[i].x) / uWave[i].z; p *= 1.0 + 0.10 * uWave[i].y * exp(-d * d); }

  vec4 v = modelViewMatrix * vec4(p, 1.0);
  float life = mix(1.0, smoothstep(0.0, 0.12, ci) * smoothstep(1.0, 0.93, ci), wi);
  life *= mix(1.0, smoothstep(0.0, 0.05, co) * smoothstep(1.0, 0.6, co), wo);
  float twinkle = 0.55 + 0.45 * sin(uPhase * (1.2 + 3.0 * aSeed.w) + aSeed.y * 60.0);
  float c = length((modelViewMatrix * vec4(0., 0., 0., 1.)).xyz);
  float blur = clamp((c + v.z - 1.7) * 0.8, 0.0, 1.0);  // very near ones go soft, like a real lens
  float size = mix(0.013, 0.042, pow(aSeed.z, 5.0)) * (1.0 + voice * 0.8) * (1.0 + blur * 2.0);
  float px = size * uPxScale / -v.z;
  float dim = min(1.0, px / 2.0); px = max(px, 2.0);
  gl_PointSize = px;
  vSoft = blur;
  vec3 col = tinted(palette(aSeed.w * 0.55 + atan(p.y, p.x) / TAU * 0.5 + 0.05));
  float heat = smoothstep(1.9, 1.0, r) * max(wi, wo);
  col = mix(col, vec3(1.0), 0.18 + 0.4 * heat * (1.0 - uTintAmt));
  vCol = col * (0.5 + 1.0 * twinkle) * life * dim * dim * (1.0 + 1.6 * voice + 1.5 * heat) / (1.0 + blur * 10.0) * uEnergy;
  vCol += waveLight(r) * 1.4 * dim * dim;
  gl_Position = projectionMatrix * v;
}
`;
export const DUST_FRAG = /* glsl */ `
varying vec3 vCol; varying float vSoft;
void main() {
  float d = length(gl_PointCoord - 0.5) * 2.0;
  float sharp = exp(-d * d * 5.0) * (1.0 - smoothstep(0.8, 1.0, d));
  float disc = smoothstep(1.0, 0.75, d) * 0.5;
  gl_FragColor = vec4(vCol * mix(sharp, disc, vSoft), 1.0);
}
`;

/** Sparks: loose light pixels that ride with the rings, some of them flashing with a small cross-shaped glint. */
export const SPARK_VERT = /* glsl */ `
${COMMON}
${ORBIT}
attribute vec4 aRing; attribute vec4 aStrand; attribute float aHue; attribute vec4 aSeed;
uniform float uSpread, uTurb, uPxScale, uRingGlow, uSparkle;
varying vec3 vCol; varying float vStar;
${RING_PATH}
void main() {
  float ang = aSeed.x * TAU + uPhase * (0.10 + 0.16 * aSeed.y) * aRing.w;
  vec3 p = at(ang) * (1.0 + (aSeed.z - 0.5) * 0.05);
  vec4 v = modelViewMatrix * vec4(p, 1.0);
  float c = length((modelViewMatrix * vec4(0., 0., 0., 1.)).xyz);
  float near = smoothstep(-0.9, 0.8, (c + v.z) / 2.6);
  float g = 0.5 + 0.5 * sin(uTime * (0.9 + 3.6 * aSeed.w) * uSparkle + aSeed.y * 400.0);
  float flash = pow(g, 14.0);
  vStar = step(0.80, aSeed.w) * flash;
  float size = mix(0.012, 0.024, aSeed.z) * (1.0 + 3.6 * vStar);
  float px = max(size * uPxScale / -v.z, 1.5);
  gl_PointSize = px;
  vec3 col = tinted(palette(aHue + ang / TAU + uPhase * 0.018));
  col = mix(col, vec3(1.0), flash * 0.55 * (1.0 - uTintAmt));
  float r = length(p);
  vCol = (col * (0.22 + 1.9 * flash) * (1.0 + 2.0 * voiceAt(r) * uAmp) + waveLight(r) * 1.2) * uRingGlow * (0.3 + 0.7 * near);
  gl_Position = projectionMatrix * v;
}
`;
export const SPARK_FRAG = /* glsl */ `
varying vec3 vCol; varying float vStar;
void main() {
  vec2 q = abs(gl_PointCoord - 0.5) * 2.0;
  float square = step(max(q.x, q.y), 0.86);
  float dot_ = step(max(q.x, q.y), 0.24);
  float glint = exp(-q.x * 26.0) * (1.0 - q.y) + exp(-q.y * 26.0) * (1.0 - q.x);
  gl_FragColor = vec4(vCol * mix(square, dot_ + glint * 0.8, smoothstep(0.02, 0.12, vStar)), 1.0);
}
`;

/** Motes: the star field sealed inside the obsidian. Bigger and pinker toward the glass, finer and bluer toward the light. */
export const MOTE_VERT = /* glsl */ `
${COMMON}
attribute vec4 aSeed; attribute vec3 aPos;
uniform float uPxScale, uConverge, uOutflow, uInPhase, uOutPhase, uCore;
varying vec3 vCol;
void main() {
  float r = length(aPos);
  float a = uPhase * (0.10 + 0.16 * (1.0 - r)) + aSeed.x * 0.4 * sin(uPhase * 0.2 + aSeed.y * TAU);
  float s = sin(a), c = cos(a);
  vec3 p = vec3(aPos.x * c + aPos.z * s, aPos.y, aPos.z * c - aPos.x * s);
  // Thinking pulls them into the light, executing drives them out to the glass.
  float ci = fract(aSeed.z + uInPhase * 0.7), co = fract(aSeed.w + uOutPhase * 0.6);
  vec3 dir = p / max(r, 1e-3);
  float w = max(uConverge, uOutflow);
  float rr = mix(r, mix(0.93, 0.12, ci * ci), smoothstep(0.0, 1.0, uConverge) * 0.8);
  rr = mix(rr, mix(0.12, 0.93, co), smoothstep(0.0, 1.0, uOutflow) * 0.8);
  rr *= 1.0 + 0.10 * uAmp * uHist[0] * (1.0 - r);
  p = dir * min(rr, 0.94);
  vec4 v = modelViewMatrix * vec4(p, 1.0);
  float cam = length((modelViewMatrix * vec4(0., 0., 0., 1.)).xyz);
  float near = clamp((cam + v.z) * 0.5 + 0.5, 0.0, 1.0);
  float tw = 0.45 + 0.55 * sin(uTime * (0.6 + 2.0 * aSeed.w) + aSeed.y * 90.0);
  float edge = smoothstep(0.35, 0.95, rr);
  float size = mix(0.010, 0.026, aSeed.z * edge) * (0.75 + 0.5 * near);
  float px = max(size * uPxScale / -v.z, 1.5);
  gl_PointSize = px;
  float pick = aSeed.x;
  vec3 col = pick < 0.40 ? uPink : pick < 0.70 ? uViolet * 1.25 : pick < 0.88 ? uBlue : uCyan;
  col = tinted(col);
  vCol = col * (0.35 + 0.95 * tw * tw) * (0.22 + 0.95 * near) * uEnergy * (1.0 + uAmp * uHist[0] * 1.4);
  vCol *= mix(1.0, smoothstep(0.0, 0.15, ci) * smoothstep(1.0, 0.85, ci), uConverge * 0.8);
  gl_Position = projectionMatrix * v;
}
`;
export const MOTE_FRAG = /* glsl */ `
varying vec3 vCol;
void main() {
  float d = length(gl_PointCoord - 0.5) * 2.0;
  gl_FragColor = vec4(vCol * smoothstep(1.0, 0.55, d), 1.0);
}
`;

/** The obsidian core: polished black volcanic glass with a light burning inside it. */
export const CORE_VERT = /* glsl */ `
varying vec3 vP, vCam;
uniform mat4 uInv;
void main() {
  vP = position;
  vCam = (uInv * vec4(cameraPosition, 1.0)).xyz;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}
`;
export const CORE_FRAG = /* glsl */ `
${COMMON}
#ifndef STEPS
#define STEPS 18
#endif
uniform float uCore, uFlow, uTurb;
uniform vec3 uRight, uUp;
varying vec3 vP, vCam;

// Folded, drifting sheets of light. Bright where the folds meet, black between: reads as plasma inside glass.
float plasma(vec3 p, float t) {
  p *= 1.9;
  float amp = 0.75;
  for (int i = 0; i < 4; i++) {
    p += amp * sin(p.yzx * 1.55 + vec3(t, t * 0.7, -t * 0.8) + float(i) * 1.7);
    p = p.zxy * 1.18; amp *= 0.78;
  }
  float g = abs(dot(sin(p), cos(p.yzx)));
  return 0.055 / (g + 0.055);
}
float box(vec3 d, vec3 dir, vec3 u, vec3 v, vec2 s) {
  float z = dot(d, dir); if (z <= 0.0) return 0.0;
  vec2 q = abs(vec2(dot(d, u), dot(d, v)) / z) - s;
  return (1.0 - smoothstep(-0.06, 0.10, q.x)) * (1.0 - smoothstep(-0.06, 0.10, q.y));
}
void main() {
  vec3 n = normalize(vP);
  vec3 rd = normalize(vP - vCam);
  float ndv = max(dot(n, -rd), 0.0);
  float t = uFlow * 0.22;

  // Obsidian breaks in shallow curved scoops; the polish follows them faintly.
  vec3 q = n * 2.3 + vec3(1.3, 4.1, 2.2);
  vec3 scoop = sin(q.yzx * 1.3 + sin(q.zxy * 1.9)) ;
  vec3 nn = normalize(n + scoop * 0.055);

  // ── Inside: walk the light ray through the glass
  vec3 dir = refract(rd, n, 1.0 / 1.28);
  float len = 2.0 * max(dot(-n, dir), 0.0);
  float dt = len / float(STEPS);
  float jit = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715))));
  vec3 sum = vec3(0.0); float through = 1.0;
  float beat = 1.0 + uAmp * uHist[0] * 1.5;
  for (int i = 0; i < STEPS; i++) {
    vec3 p = n + dir * (float(i) + jit) * dt;
    float r = length(p);
    float d = plasma(p, t);
    float shell = smoothstep(1.0, 0.80, r) * smoothstep(0.10, 0.45, r);
    vec3 c = palette(0.05 + dot(p, normalize(uRight - uUp)) * 0.26 + 0.08 * sin(t + p.y * 2.0));
    sum += tinted(c) * d * d * shell * (0.25 + 0.5 / (0.35 + r * r * 2.2)) * through * dt;
    through *= exp(-dt * (0.55 + d * 0.5));
  }
  vec3 col = sum * 0.62 * uCore * beat * (0.7 + 0.3 * uTurb);

  // ── The source: a small, very bright heart
  float b = length(cross(dir, n));
  vec3 heart = mix(tinted(mix(uCyan, uViolet, smoothstep(0.05, 0.5, b))), vec3(1.0), 0.7 * exp(-b * b * 22.0) * (1.0 - 0.7 * uTintAmt));
  col += heart * (0.030 / (b * b + 0.05)) * uCore * beat * smoothstep(0.85, 0.35, b);

  // ── Polished surface: soft studio lights in Ryze colors
  vec3 f = normalize(cross(uRight, uUp));
  vec3 rf = reflect(rd, nn);
  float fres = pow(1.0 - ndv, 4.0);
  vec3 refl = vec3(0.0);
  vec3 k1 = normalize(-uRight * 0.75 + uUp * 0.85 + f * 0.55);
  refl += vec3(0.80, 0.95, 1.0) * box(rf, k1, normalize(cross(uUp, k1)), normalize(cross(k1, normalize(cross(uUp, k1)))), vec2(0.34, 0.13)) * 0.42;
  vec3 k2 = normalize(uRight * 0.95 - uUp * 0.45 + f * 0.15);
  refl += tinted(uPink) * box(rf, k2, uUp, normalize(cross(k2, uUp)), vec2(0.8, 0.10)) * 0.65;
  vec3 k3 = normalize(-uRight - uUp * 0.25 + f * 0.05);
  refl += tinted(uCyan) * box(rf, k3, uUp, normalize(cross(k3, uUp)), vec2(0.9, 0.08)) * 0.55;
  col += refl * (0.16 + 0.84 * fres);

  // ── Rim: cyan upper left through to pink lower right, as on the logo
  float ang = dot(n, normalize(uRight - uUp));
  vec3 rim = mix(uCyan, uBlue, smoothstep(-0.9, -0.2, ang));
  rim = mix(rim, uViolet, smoothstep(-0.3, 0.3, ang));
  rim = mix(rim, uPink, smoothstep(0.2, 0.85, ang));
  col += tinted(rim) * (pow(1.0 - ndv, 3.2) * 1.15 + pow(1.0 - ndv, 9.0) * 1.6) * (0.65 + 0.35 * uCore) * beat;
  col += waveLight(1.0) * fres;
  col += vec3(0.0035, 0.004, 0.007);
  gl_FragColor = vec4(col, 1.0);
}
`;

/** Behind everything: the corona, faint rays and the haze the core throws into space. */
export const HALO_VERT = /* glsl */ `varying vec2 vQ; void main() { vQ = position.xy; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`;
export const HALO_FRAG = /* glsl */ `
${COMMON}
uniform float uCore, uFlow, uRadius;
varying vec2 vQ;
void main() {
  float r = length(vQ), a = atan(vQ.y, vQ.x + 1e-5);
  float g = dot(vQ / max(r, 1e-3), normalize(vec2(1.0, -1.0)));
  vec3 col = mix(uCyan, uBlue, smoothstep(-0.9, -0.2, g));
  col = mix(col, uViolet, smoothstep(-0.35, 0.3, g));
  col = mix(col, uPink, smoothstep(0.2, 0.9, g));
  col = tinted(col);
  float d = max(r - uRadius, 0.0);
  float t = uFlow * 0.25;
  float rays = 0.5 + 0.5 * sin(a * 7.0 + t + sin(a * 3.0 - t * 1.3) * 1.6);
  rays *= 0.5 + 0.5 * sin(a * 13.0 - t * 1.7 + sin(a * 5.0 + t) * 1.2);
  float voice = 1.0 + 1.9 * voiceAt(r) * uAmp;
  float light = exp(-d * 6.5) * (0.05 + 0.09 * rays) + exp(-d * 1.9) * 0.012 + exp(-d * 26.0) * 0.30;
  vec3 c = col * light * uCore * voice * smoothstep(4.2, 1.6, r);
  gl_FragColor = vec4(c, 1.0);
}
`;

/** Shock waves: a thin bubble of light growing out from the core (complete, error, each task sent). */
export const WAVE_FRAG = /* glsl */ `
${COMMON}
uniform float uSparkle;
varying vec2 vQ;
void main() {
  float r = length(vQ), a = atan(vQ.y, vQ.x + 1e-5);
  vec3 c = vec3(0.0);
  for (int i = 0; i < WAVES; i++) {
    float R = uWave[i].x, s = uWave[i].y;
    float wob = 0.012 * sin(a * 6.0 + R * 5.0) + 0.008 * sin(a * 11.0 - R * 7.0);
    float d = r - R - wob;
    // Made of the same light pixels as the rings.
    float n = floor(R * 95.0), cell = floor(a / TAU * n), lane = floor(d * 26.0);
    float rnd = fract(sin(cell * 12.9898 + lane * 78.233 + floor(uTime * 9.0) * uSparkle * 3.1) * 43758.5453);
    vec2 q = abs(vec2(fract(a / TAU * n), fract(d * 26.0)) - 0.5);
    float px = step(max(q.x, q.y), 0.40) * exp(-d * d * 160.0) * rnd * rnd * rnd * 1.5;
    float line = exp(-d * d * 1400.0) * (0.45 + 0.25 * sin(a * 3.0 + R * 2.0)) + px;
    float skin = d < 0.0 ? exp(d * 5.0) * 0.02 : exp(-d * 26.0) * 0.03;
    c += uWaveCol[i] * s * (line + skin);
  }
  gl_FragColor = vec4(c * smoothstep(4.4, 2.6, r), 1.0);
}
`;

/** The official logo, floating inside the glass. Its colors are never changed; it only gets brighter or dimmer. */
export const LOGO_VERT = /* glsl */ `varying vec2 vUv; void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`;
export const LOGO_FRAG = /* glsl */ `
uniform sampler2D uMap; uniform float uShow, uLight;
varying vec2 vUv;
void main() {
  float r = length(vUv - 0.5);
  float disc = 1.0 - smoothstep(0.468, 0.478, r);      // the logo's own round edge: hides the square's black corners
  vec3 c = texture2D(uMap, vUv).rgb * uLight;
  gl_FragColor = vec4(c, disc * uShow);
}
`;

/** Last step: film-style highlights, a soft edge falloff and a touch of grain so black never bands. */
export const FINAL_FRAG = /* glsl */ `
uniform sampler2D tDiffuse; uniform float uGrain, uSeed, uAlpha, uVignette;
varying vec2 vUv;
float hash(vec2 p) { return fract(sin(dot(p, vec2(12.9898, 78.233)) + uSeed) * 43758.5453); }
void main() {
  vec3 c = texture2D(tDiffuse, vUv).rgb;
  c = max(c - 0.006, 0.0);                             // the darkest haze goes to true black
  vec2 q = vUv - 0.5;
  c *= 1.0 - uVignette * smoothstep(0.35, 0.95, length(q) * 1.25);
  // Roll off by the brightest channel so cyan and pink stay cyan and pink instead of washing to white.
  float m = max(c.r, max(c.g, c.b));
  float k = m < 0.6 ? 1.0 : (0.6 + 0.4 * (1.0 - exp(-(m - 0.6) / 0.55))) / m;
  c = c * k + vec3(max(m - 1.5, 0.0)) * 0.10;
  c = min(c, 1.0);
  c = mix(c * 12.92, 1.055 * pow(max(c, 1e-5), vec3(1.0 / 2.4)) - 0.055, step(0.0031308, c));
  float g = hash(gl_FragCoord.xy) - 0.5;
  float a = mix(1.0, max(c.r, max(c.g, c.b)), uAlpha);
  c += g * uGrain * (uAlpha > 0.5 ? a : 1.0);
  gl_FragColor = vec4(max(c, 0.0), a);
}
`;
