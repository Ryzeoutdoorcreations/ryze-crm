import test from "node:test";
import assert from "node:assert/strict";
import { pickableReps } from "../src/lib/rep-pick";

const owner = { id: "o", name: "Olive Owner", sales: false, me: true };
const manager = { id: "m", name: "Max Manager", sales: false, me: false };
const rep = { id: "r", name: "Remy Rep", sales: true, me: false };

test("the signed-in owner is offered first, once, marked (me)", () => {
  assert.deepEqual(pickableReps([manager, owner, rep]).map((r) => r.name), ["Olive Owner (me)", "Remy Rep"]);
  assert.deepEqual(pickableReps([manager, owner, rep], "o").map((r) => r.id), ["o", "r"]);
});

test("everyone else still sees Sales Reps only, plus whoever is on it now", () => {
  const reps = [manager, { ...owner, me: false }, rep];
  assert.deepEqual(pickableReps(reps).map((r) => r.id), ["r"]);
  assert.deepEqual(pickableReps(reps, "o").map((r) => r.id), ["o", "r"]);
});
