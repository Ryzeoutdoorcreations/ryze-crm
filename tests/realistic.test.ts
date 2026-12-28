import { test } from "node:test";
import assert from "node:assert/strict";
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import { cleanLabels, designKeyOf, materialsOf, renderPrompt, standingOf } from "../src/lib/realistic";
import { paintSet, pictureCost, pictureIn, type RenderJob } from "../src/lib/realistic-ai";
import { bestAngle, facingYard, fitCamera, rectOf, roomiest, seenFrom } from "../src/components/site-drawing/realistic-shot";
import { cleanDrawing, type Shape } from "../src/lib/site-drawing";
import { Vector3 } from "three";
import type { XY } from "../src/components/site-drawing/geometry";

const box = (x0: number, z0: number, x1: number, z1: number): XY[] => [[x0, z0], [x1, z0], [x1, z1], [x0, z1]];

test("labels: junk is dropped, good ones kept", () => {
  assert.deepEqual(cleanLabels([{ t: "pill", text: " Turf ", sub: "10' × 20'", x: 0.5, y: 0.5 }, { t: "pill", text: "", x: 0, y: 0 }, { t: "arrow", text: "9'", x1: 0, y1: 0, x2: 9, y2: 0 }, null, 4]),
    [{ t: "pill", text: "Turf", sub: "10' × 20'", x: 0.5, y: 0.5 }]);
  assert.deepEqual(cleanLabels("x"), []);
});

test("design key follows the design, not notes", () => {
  const s = [{ id: "a", kind: "area", category: "turf", label: "", points: [[1, 1]], items: [] }] as unknown as Shape[];
  const note = { id: "n", kind: "text", category: "text", label: "call Bob", points: [[1, 1]], items: [] } as unknown as Shape;
  assert.equal(designKeyOf(s, undefined), designKeyOf([...s, note], undefined));
  assert.notEqual(designKeyOf(s, undefined), designKeyOf([{ ...s[0], category: "pavers" }], undefined));
});

test("prompt has materials but never the rep's own words", () => {
  const data = cleanDrawing({ center: [33, -111], zoom: 20, shapes: [
    { id: "a", kind: "area", category: "turf", label: "Smith yard", points: [[33, -111], [33, -111.001], [33.001, -111]], items: [{ productId: "p", basis: "measure", factor: 1 }] },
    { id: "t", kind: "text", category: "text", label: "gate code 1234", points: [[33, -111]], items: [] }] });
  const p = renderPrompt("top", "evening", materialsOf(data, new Map([["p", { name: "Cali Lush", unit: "SQFT" }]])));
  assert.match(p, /artificial turf: Cali Lush/);
  assert.doesNotMatch(p, /Smith|1234/);
});

test("pictures face the house square on, with the whole design in frame", () => {
  const house = box(-30, -40, 30, -15), yard = box(-30, -15, 30, 40);
  const spots = [[0, 0], [-20, 30], [20, 30]].map((p) => ({ p: p as XY, w: 1 })), front = facingYard([house], spots);
  assert.ok(Math.abs(front.dir[0]) < 1e-9 && front.dir[1] === 1);
  assert.deepEqual(front.wall, [[30, -15], [-30, -15]]);
  const pts = [...house, ...yard].map(([x, z]) => new Vector3(x, 0, z)), angle = bestAngle(front, spots, []);
  assert.deepEqual(angle, { dir: front.dir, pitch: 28 });
  for (const v of ["3d", "top"] as const) {
    const cam = fitCamera(pts, front, angle, v, 80);
    assert.ok(cam.position.y > 5);
    const up = new Vector3(), look = new Vector3(); cam.matrixWorld.extractBasis(new Vector3(), up, look);
    // the top view looks straight down with the house at the top of the picture; the 3D view stands behind the yard
    if (v === "top") assert.ok(look.y > 0.9999 && up.z < -0.9999); else assert.ok(cam.position.z > 0 && look.y < 0.6);
    for (const [x, z] of [...house, ...yard]) { const q = new Vector3(x, 0, z).project(cam); assert.ok(Math.abs(q.x) <= 1 && Math.abs(q.y) <= 1, `${v} ${x},${z}`); }
  }
});

test("a long house with the yard on its short side is seen from the yard, over the walls", () => {
  // the house's long side is 90 ft; the yard is past its 40 ft end, with a putting green down the 8 ft side yard
  const house = box(-20, -90, 20, 0), spots = [[0, 15], [-15, 25], [15, 25], [24, 5], [24, -10], [24, -20]].map((p) => ({ p: p as XY, w: 1 }));
  const blocks = [[[28, -90], [28, 35]], [[-28, 35], [28, 35]], ...house.map((a, i) => [a, house[(i + 1) % 4]])].map(([a, b], i) => ({ a: a as XY, b: b as XY, h: i < 2 ? 6 : 10 }));
  const front = facingYard([house], spots), angle = bestAngle(front, spots, blocks);
  assert.ok(front.dir[1] > 0.99);
  assert.ok(angle.dir[1] > 0.5);
  assert.equal(seenFrom(angle.dir, angle.pitch, spots, blocks), 1);
  assert.ok(seenFrom([1, 0], 25, spots, blocks) < 1);
});

test("only what's drawn is named: no pergola, and Happy Putt is the putting green", () => {
  const at = [[33, -111], [33, -111.001], [33.001, -111]], prods = new Map([["t", { name: "Artificial Turf- Cali Lush", unit: "SQFT" }], ["g", { name: "Artificial Turf- Happy Putt", unit: "SQFT" }]]);
  const sh = (id: string, category: string, productId?: string) => ({ id, kind: "area", category, points: at, items: productId ? [{ productId, basis: "measure", factor: 1 }] : [] });
  const data = cleanDrawing({ shapes: [sh("h", "house"), sh("t", "turf", "t"), sh("g", "turf", "g"), sh("p", "patio")] });
  assert.match(materialsOf(data, prods).join("|"), /artificial turf \(the darker green\): Artificial Turf- Cali Lush\|putting green .*Happy Putt/);
  assert.deepEqual(standingOf(data, prods), ["house", "covered patio roof"]);
  for (const v of ["3d", "top"] as const) assert.doesNotMatch(renderPrompt(v, "day", materialsOf(data, prods), standingOf(data, prods)), /pergola|kitchen|fire pit/i);
  assert.ok(standingOf({ ...data, models: [{ kind: "pergola", at: [33, -111], rot: 0 }] }, prods).includes("pergola"));
});

test("design key: the same before and after saving", () => {
  const raw = [{ category: "turf", id: "a", kind: "area", points: [[33, -111], [33, -111.001], [33.001, -111]], items: [], label: "", fill: undefined }] as unknown as Shape[];
  assert.equal(designKeyOf(raw, undefined), designKeyOf(cleanDrawing(JSON.parse(JSON.stringify({ shapes: raw }))).shapes, undefined));
});

test("a surface's name lands off the pool cut out of it", () => {
  const p = roomiest([[box(0, 0, 40, 30), box(10, 5, 38, 25)]])!;
  assert.ok(p[0] < 10);
  assert.deepEqual(rectOf(box(0, 0, 40, 30)), [40, 30]);
  assert.equal(rectOf([[0, 0], [10, 0], [14, 9], [0, 9]]), null);
});

test("cost: Google's token prices, or the list price when it doesn't say", () => {
  assert.equal(pictureCost({ total_input_tokens: 2000, total_output_tokens: 1680, output_tokens_by_modality: [{ modality: "image", tokens: 1680 }] }), 53_400);
  assert.ok(pictureCost(undefined) >= 50_400);
});

test("a set: each picture is painted from its own view only; one failing doesn't stop the other", async () => {
  const asks: { input: { type: string; text?: string; data?: string }[]; store: boolean }[] = [];
  const srv = createServer((req, res) => {
    let b = ""; req.on("data", (c) => (b += c)); req.on("end", () => {
      asks.push(JSON.parse(b));
      if (asks[asks.length - 1].input[0].text === "Pc") { res.writeHead(400, { "Content-Type": "application/json" }); return res.end(JSON.stringify({ error: { message: "API key not valid" } })); }
      res.writeHead(200, { "Content-Type": "application/json" });
      res.end(JSON.stringify({ steps: [{ type: "thought" }, { type: "model_output", content: [{ type: "image", mime_type: "image/jpeg", data: `pic-${asks[asks.length - 1].input[1].data}` }] }] }));
    });
  });
  await new Promise<void>((ok) => srv.listen(0, ok));
  process.env.GEMINI_BASE_URL = `http://127.0.0.1:${(srv.address() as AddressInfo).port}`;
  const job: RenderJob = { model: "m", items: ["a", "b", "c"].map((id) => ({ id, prompt: `P${id}`, guide: `g${id}` })) };
  const done: string[] = [], failed: string[] = [];
  await paintSet(job, async (id, p) => { done.push(`${id}:${p.data}`); }, async (id, e) => { failed.push(`${id}:${e}`); });
  srv.close();
  assert.deepEqual(done.sort(), ["a:pic-ga", "b:pic-gb"]);
  assert.deepEqual(failed, ["c:Google said: API key not valid"]);
  assert.deepEqual(asks.map((a) => a.input.map((i) => i.data ?? i.text).join()).sort(), ["Pa,ga", "Pb,gb", "Pc,gc"]);
  assert.equal(asks[0].store, false);
  assert.equal(pictureIn({ steps: [] }), null);
});
