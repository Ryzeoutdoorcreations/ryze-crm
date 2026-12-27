import test from "node:test";
import assert from "node:assert/strict";
import { areaFt, cameraPlan, cleanCameraResult, closeGrade, closeLoop, scaleShapes, sidesOf, squareDeg, tapeScale, type CameraResult, type XY } from "../src/lib/camera-measure";
import { placeFlat } from "../src/lib/moasure-import";
import { areaSqFt } from "../src/lib/site-drawing";
import { makeFrame } from "../src/components/site-drawing/geometry";

const M = 0.3048;
/** Corners in feet as you'd see them from above (x right, y toward you), at a sloping height, as the app sends them. */
const walk = (pts: XY[], type: "yard" | "house" | "patio" | "wall" = "yard", check?: XY) => ({ type, closed: type !== "wall",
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
  const [s] = cameraPlan(result(walk(walked, "yard", drift(200))));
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
  const plan = cameraPlan(result(walk(big, "yard", [0, 0]), walk([[0, 0], [10.4, 0]], "wall")));
  assert.equal(plan[0].grade, "good");
  const k = tapeScale(sidesOf(plan)[0].ft, 40)!, fixed = scaleShapes(plan, k);
  near(areaFt(fixed[0].points), 950);
  near(sidesOf(fixed).at(-1)!.ft, 10);
  assert.equal(tapeScale(40, 20), null); // the wrong side
  assert.equal(tapeScale(40, 0), null);
});

test("sides: a closed shape has one per corner, a wall has one less", () =>
  assert.equal(sidesOf(cameraPlan(result(walk(L), walk([[0, 0], [5, 0], [5, 5]], "wall")))).length, 8));

test("the longest house side is laid flat", () => {
  const turn = ([x, y]: XY, d: number): XY => { const a = d * Math.PI / 180; return [x * Math.cos(a) - y * Math.sin(a), x * Math.sin(a) + y * Math.cos(a)]; };
  const plan = cameraPlan(result(walk(L), walk(([[0, 0], [30, 0], [30, 12], [0, 12]] as XY[]).map((p) => turn(p, 25)), "house")));
  const ll = placeFlat([plan[1]], [33.3, -111.8], squareDeg(plan))[0], ft = ll.map(makeFrame([33.3, -111.8]).toFt);
  near(ft[0][1], ft[1][1], 0.3);
});

test("two of a kind are numbered; junk from the app is dropped", () => {
  assert.deepEqual(cameraPlan(result(walk(L), walk(L), walk(L, "house"))).map((s) => s.name), ["Yard 1", "Yard 2", "House"]);
  assert.equal(cleanCameraResult(undefined), null);
  assert.equal(cleanCameraResult({ shapes: [{ type: "yard", points: [[0, 0, 0], [1, 0, 0]] }] }), null);
  assert.equal(cleanCameraResult({ shapes: [{ type: "yard", points: [[0, 0, 0], [1, 0, 0], [1, 0, NaN], [0, 0, 1]] }] })!.shapes[0].points.length, 3);
});
