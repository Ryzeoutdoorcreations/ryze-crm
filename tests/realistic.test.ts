import { test } from "node:test";
import assert from "node:assert/strict";
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import { cleanLabels, designKeyOf, materialsOf, renderPrompt } from "../src/lib/realistic";
import { paintSet, pictureCost, pictureIn, type RenderJob } from "../src/lib/realistic-ai";
import { facingYard, fitCamera, rectOf, roomiest } from "../src/components/site-drawing/realistic-shot";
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
  const front = facingYard([house], 1);
  assert.ok(Math.abs(front.dir[0]) < 1e-9 && front.dir[1] === 1);
  assert.deepEqual(front.wall, [[30, -15], [-30, -15]]);
  const shapes = [{ id: "y", kind: "area", category: "turf" }] as unknown as Shape[];
  for (const v of ["3d", "top"] as const) {
    const cam = fitCamera(shapes, new Map([["y", yard]]), [house], front, v, 80);
    assert.ok(cam.position.y > 5);
    const up = new Vector3(), look = new Vector3(); cam.matrixWorld.extractBasis(new Vector3(), up, look);
    // the top view looks straight down with the house at the top of the picture; the 3D view stands behind the yard
    if (v === "top") assert.ok(look.y > 0.9999 && up.z < -0.9999); else assert.ok(cam.position.z > 0 && look.y < 0.6);
    for (const [x, z] of [...house, ...yard]) { const q = new Vector3(x, 0, z).project(cam); assert.ok(Math.abs(q.x) <= 1 && Math.abs(q.y) <= 1, `${v} ${x},${z}`); }
  }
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
