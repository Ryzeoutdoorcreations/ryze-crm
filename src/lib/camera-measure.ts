/**
 * "Measure with camera" on site drawings (David 2026-12-26, test version): the RyzeOS app's camera screen
 * (ios/App/App/YardMeasure.swift) sends back the corners the rep dropped walking the yard, in meters. This turns them into
 * a flat plan in feet. The first line goes around the whole yard and house (David: no picking what's what while walking);
 * the rep marks which sides are house or yard wall on the drawing. Any lines after it are pools, planters and the like.
 *  - Closing check: the first corner is measured again at the end. How far off it lands is the drift, and it's spread back
 *    along the walk (the surveyor's "compass rule") so the outline closes.
 *  - Taped side: the closing check can't see a scale error (an outline that's 3% too big still closes perfectly), so one side
 *    measured with a tape sets the scale for everything.
 */
import { Capacitor, registerPlugin } from "@capacitor/core";

/** What the app sends: x/z are the ground, y is up, in meters. `curve` lists the points Trace curve dropped between corners. */
export type CameraShape = { points: [number, number, number][]; curve: number[]; check?: [number, number, number] };
export type CameraResult = { shapes: CameraShape[]; at: string; lidar: boolean; trackingLosses: number };

type Plugin = {
  measure(o: { ref: string }): Promise<{ done: boolean; result?: unknown }>;
  pending(o: { ref: string }): Promise<{ result?: unknown }>;
  clear(): Promise<void>;
};
const YardMeasure = registerPlugin<Plugin>("YardMeasure");
/** Only in app builds that have the camera screen (1.8+), so nobody else sees the tool while it's being tested. */
export const hasCameraMeasure = () => Capacitor.isNativePlatform() && Capacitor.isPluginAvailable("YardMeasure");
/** Opens the camera. Null when the rep closed it without keeping anything. */
export async function measureWithCamera(drawingId: string) {
  const r = await YardMeasure.measure({ ref: drawingId });
  return r.done ? cleanCameraResult(r.result) : null;
}
/** A measurement of this drawing that never got placed (the page reloaded, or the rep left). */
export const pendingMeasure = async (drawingId: string) => cleanCameraResult((await YardMeasure.pending({ ref: drawingId })).result);
export const clearMeasure = () => YardMeasure.clear();

const FT_PER_M = 3.280839895;
const isPoint = (v: unknown): v is [number, number, number] => Array.isArray(v) && v.length === 3 && v.every((n) => typeof n === "number" && Number.isFinite(n) && Math.abs(n) < 5000);

export function cleanCameraResult(raw: unknown): CameraResult | null {
  const r = raw as Partial<CameraResult> | null | undefined;
  if (!r || !Array.isArray(r.shapes)) return null;
  const shapes = r.shapes.flatMap((s): CameraShape[] => {
    if (!s || !Array.isArray(s.points) || !s.points.every(isPoint) || s.points.length < 2) return [];
    const n = s.points.length, curve = Array.isArray(s.curve) ? s.curve.filter((i) => Number.isInteger(i) && i > 0 && i < n) : [];
    return [{ points: s.points, curve, ...(n > 2 && isPoint(s.check) ? { check: s.check } : {}) }];
  });
  return shapes.length ? { shapes, at: typeof r.at === "string" ? r.at : "", lidar: r.lidar === true, trackingLosses: Number(r.trackingLosses) || 0 } : null;
}

export type XY = [number, number];
/** `points` in feet seen from above, y up the page (the same way round as Moasure files, see placeFlat). */
export type PlanShape = {
  name: string; closed: boolean; points: XY[];
  /** Point numbers along a curve, as on drawings (Shape.arcPts) */
  arcPts: number[];
  /** How far off the first corner was the second time, in feet; null when it wasn't checked */
  closeFt: number | null; grade: CloseGrade | null;
};
export type CloseGrade = "good" | "fair" | "poor";

const len = (a: XY, b: XY) => Math.hypot(b[0] - a[0], b[1] - a[1]);
/** ARKit's z points toward you when x points right, so "up the page" is -z. Getting this wrong would mirror the yard. */
const plan = ([x, , z]: [number, number, number]): XY => [x * FT_PER_M, -z * FT_PER_M];

/** 6 inches is as well as anyone aims; past that it's judged against how far the rep walked. "poor" matches the app's own warning. */
export function closeGrade(offFt: number, aroundFt: number): CloseGrade {
  if (offFt > Math.max(0.15 * FT_PER_M, aroundFt * 0.015)) return "poor";
  return offFt > Math.max(0.25, aroundFt * 0.005) ? "fair" : "good";
}

/** Spreads the closing error along the walk: corners measured later have drifted more, so they move more. */
export function closeLoop(points: XY[], check: XY): XY[] {
  const e: XY = [check[0] - points[0][0], check[1] - points[0][1]];
  const legs = points.map((p, i) => len(p, i + 1 < points.length ? points[i + 1] : check));
  const total = legs.reduce((a, b) => a + b, 0);
  if (!total) return points;
  let walked = 0;
  return points.map((p, i) => { const f = walked / total; walked += legs[i]; return [p[0] - e[0] * f, p[1] - e[1] * f]; });
}

/**
 * A traced curve is kept as short curved sides, a corner every 6 points: the drawing treats a curved side as part of a circle,
 * and a freeform pool isn't one, but 6 ft of its edge is close enough that moving a corner keeps the shape.
 */
const RUN = 6;
export function arcPoints(curve: number[]): number[] {
  const on = new Set(curve), out: number[] = [];
  let run = 0;
  for (let i = 0; i <= Math.max(0, ...curve); i++) {
    if (!on.has(i)) run = 0;
    else if (++run % RUN) out.push(i);
  }
  return out;
}

export function cameraPlan(r: CameraResult): PlanShape[] {
  return r.shapes.map((s, k) => {
    const raw = s.points.map(plan), check = s.check ? plan(s.check) : null, closed = raw.length > 2;
    const closeFt = check ? len(raw[0], check) : null;
    const points = check ? closeLoop(raw, check) : raw;
    return { name: k ? `Area ${k}` : "Yard and house", closed, points, arcPts: arcPoints(s.curve), closeFt,
      grade: closeFt === null ? null : closeGrade(closeFt, pathFt(points, true)) };
  });
}

export const pathFt = (p: XY[], closed: boolean) => p.reduce((t, a, i) => (i + 1 < p.length ? t + len(a, p[i + 1]) : closed ? t + len(a, p[0]) : t), 0);
export function areaFt(p: XY[]) {
  let t = 0;
  for (let i = 0; i < p.length; i++) { const a = p[i], b = p[(i + 1) % p.length]; t += a[0] * b[1] - b[0] * a[1]; }
  return Math.abs(t / 2);
}

export type Side = { shape: number; i: number; a: XY; b: XY; ft: number };
/** Every straight side of every shape, in the order it was walked (nobody tapes a curve). */
export const straightSides = (shapes: PlanShape[]): Side[] => shapes.flatMap((s, shape) => {
  const arc = new Set(s.arcPts);
  return s.points.slice(0, s.closed ? undefined : -1).flatMap((a, i) => {
    const j = (i + 1) % s.points.length, b = s.points[j];
    return arc.has(i) || arc.has(j) ? [] : [{ shape, i, a, b, ft: len(a, b) }];
  });
});

/** How much to stretch or shrink everything so the taped side comes out right. Null when it can't be the same side. */
export function tapeScale(measuredFt: number, tapedFt: number): number | null {
  const k = tapedFt / measuredFt;
  return measuredFt > 0 && Number.isFinite(k) && k >= 0.8 && k <= 1.25 ? k : null;
}
export const scaleShapes = (shapes: PlanShape[], k: number): PlanShape[] => shapes.map((s) => ({ ...s, points: s.points.map(([x, y]): XY => [x * k, y * k]) }));

/** Degrees clockwise that lay the longest straight side flat across the page, turning it as little as possible. */
export function squareDeg(shapes: PlanShape[]): number {
  const side = straightSides(shapes).sort((a, b) => b.ft - a.ft)[0];
  if (!side) return 0;
  const up = (Math.atan2(side.b[1] - side.a[1], side.b[0] - side.a[0]) * 180) / Math.PI;
  const deg = up - 90 * Math.round(up / 90);
  return Math.round(deg * 2) / 2 || 0;
}
