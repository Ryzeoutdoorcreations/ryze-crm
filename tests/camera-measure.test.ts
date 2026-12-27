import test from "node:test";
import assert from "node:assert/strict";
import { areaFt, cameraPlan, cleanCameraResult, closeGrade, arcPoints, closeLoop, scaleShapes, squareDeg, straightSides, tapeScale, type CameraResult, type XY } from "../src/lib/camera-measure";
import { placeFlat } from "../src/lib/moasure-import";
import { areaSqFt } from "../src/lib/site-drawing";
import { makeFrame, sidesOf } from "../src/components/site-drawing/geometry";

const M = 0.3048;
/** Corners in feet as you'd see them from above (x right, y toward you), at a sloping height, as the app sends them. */
const walk = (pts: XY[], check?: XY, curve: number[] = []) => ({ curve,
  points: pts.map(([x, y], i) => [x * M, -1.4 + i * 0.05, y * M] as [number, number, number]), ...(check ? { check: [check[0] * M, -1.4, check[1] * M] as [number, number, number] } : {}) });
const result = (...shapes: CameraResult["shapes"]): CameraResult => ({ shapes, at: "2026-12-27T03:00:00Z", lidar: false, trackingLosses: 0 });
const near = (a: number, b: number, tol = 0.01) => assert.ok(Math.abs(a - b) <= tol, `${a} should be ${b}`);
const L: XY[] = [[0, 0], [40, 0], [40, 20], [15, 20], [15, 30], [0, 30]]; // 950 sq ft

test("an L-shaped yard lands on the drawing at real size and not mirrored", () => {
  const [yard] = cameraPlan(result(walk(L)));
  near(areaFt(yard.points), 950);
  const origin: [number, number] = [33.3, -111.8], ll = placeFlat([yard], origin, 0)[0];
  near(areaSqFt(ll), 950, 0.5);
  // The canvas has x right and y down, the same as looking down at the yard: corners keep their places.
  const ft = ll.map(makeFrame(origin).toFt);
  ft.forEach((p, i) => { near(p[0] - ft[0][0], L[i][0], 0.02); near(p[1] - ft[0][1], L[i][1], 0.02); });
});

test("drift is spread along the walk, so a steadily drifting walk comes back true", () => {
  const sq: XY[] = [[0, 0], [50, 0], [50, 50], [0, 50]], drift = (d: number): XY => [d * 0.01, d * -0.004];
  const walked = sq.map(([x, y], i): XY => [x + drift(i * 50)[0], y + drift(i * 50)[1]]);
  closeLoop(walked, drift(200)).forEach((p, i) => { near(p[0], sq[i][0], 0.05); near(p[1], sq[i][1], 0.05); });
  const [s] = cameraPlan(result(walk(walked, drift(200))));
  near(s.closeFt!, Math.hypot(2, 0.8));
  assert.equal(s.grade, "fair");
});

test("closing grades", () => {
  assert.equal(closeGrade(0.2, 200), "good");
  assert.equal(closeGrade(2, 200), "fair");
  assert.equal(closeGrade(3.5, 200), "poor");
  assert.equal(closeGrade(0.4, 20), "fair");
});

test("a perfect close says nothing about scale; the taped side fixes every shape", () => {
  const big = L.map(([x, y]): XY => [x * 1.04, y * 1.04]);
  const plan = cameraPlan(result(walk(big, [0, 0]), walk([[0, 0], [10.4, 0]])));
  assert.equal(plan[0].grade, "good");
  const k = tapeScale(straightSides(plan)[0].ft, 40)!, fixed = scaleShapes(plan, k);
  near(areaFt(fixed[0].points), 950);
  near(straightSides(fixed).at(-1)!.ft, 10);
  assert.equal(tapeScale(40, 20), null); // the wrong side
  assert.equal(tapeScale(40, 0), null);
});

test("sides to tape: every straight one, none of a curve; two points are just a line", () => {
  assert.equal(straightSides(cameraPlan(result(walk(L), walk([[0, 0], [5, 0]])))).length, 7);
  const bowed: XY[] = [[0, 0], [30, 0], [30, 20], [20, 24], [10, 24], [0, 20]];
  assert.deepEqual(straightSides(cameraPlan(result(walk(bowed, undefined, [3, 4])))).map((x) => x.i), [0, 1, 5]);
});

test("the longest straight side is laid flat", () => {
  const a = 25 * Math.PI / 180, turned = L.map(([x, y]): XY => [x * Math.cos(a) - y * Math.sin(a), x * Math.sin(a) + y * Math.cos(a)]);
  const plan = cameraPlan(result(walk(turned)));
  const ft = placeFlat([plan[0]], [33.3, -111.8], squareDeg(plan))[0].map(makeFrame([33.3, -111.8]).toFt);
  near(ft[0][1], ft[1][1], 0.3);
});

test("a freeform pool keeps its traced edge and size, as short curved sides", () => {
  const pool = Array.from({ length: 50 }, (_, i): XY => { const t = (i / 50) * 2 * Math.PI, r = 9 + 2.5 * Math.cos(2 * t) + Math.sin(3 * t); return [30 + r * Math.cos(t), 15 + r * Math.sin(t)]; });
  const [, p] = cameraPlan(result(walk(L), walk(pool, undefined, Array.from({ length: 48 }, (_, i) => i + 1))));
  near(areaFt(p.points), areaFt(pool), 0.1);
  assert.equal(p.points.length, 50);
  const sides = sidesOf(p.points, true, p.arcPts);
  assert.ok(sides.length >= 8 && sides.every((x) => x.inner.length <= 5), `${sides.length} sides`);
});
test("curve corners: each run is split on its own", () => assert.deepEqual(arcPoints([1, 2, 3, 4, 5, 6, 7, 12, 13]), [1, 2, 3, 4, 5, 7, 12, 13]));

test("names, and junk from the app is dropped", () => {
  assert.deepEqual(cameraPlan(result(walk(L), walk(L))).map((x) => x.name), ["Yard and house", "Area 1"]);
  assert.equal(cleanCameraResult(undefined), null);
  assert.equal(cleanCameraResult({ shapes: [{ points: [[0, 0, 0]] }, { points: [[0, 0, 0], [1, 0, NaN]] }] }), null);
  assert.deepEqual(cleanCameraResult({ shapes: [{ points: [[0, 0, 0], [1, 0, 0], [0, 0, 1]], curve: [0, 1, 9] }] })!.shapes[0].curve, [1]);
});
