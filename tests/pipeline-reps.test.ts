import test from "node:test";
import assert from "node:assert/strict";
import { NO_REP, repsOnBoard, sumTotals, type RepStageTotal } from "../src/lib/pipeline-reps";

const totals: RepStageTotal[] = [
  { stageId: "quote", ownerId: "a", count: 2, value: 100 },
  { stageId: "won", ownerId: "a", count: 1, value: 50 },
  { stageId: "quote", ownerId: "b", count: 3, value: 10 },
  { stageId: "quote", ownerId: null, count: 1, value: 5 },
];

test("reps are listed by name, Unassigned last and only when a deal has no rep", () => {
  const owners = [{ id: "b", name: "Zed" }, { id: "a", name: "Amy" }];
  assert.deepEqual(repsOnBoard(owners, totals).map((r) => r.id), ["a", "b", NO_REP]);
  assert.deepEqual(repsOnBoard(owners, totals.slice(0, 3)).map((r) => r.id), ["a", "b"]);
});

test("totals are per rep, for no rep, or for everyone", () => {
  assert.deepEqual(sumTotals(totals, "a", ["quote"]), { count: 2, value: 100 });
  assert.deepEqual(sumTotals(totals, NO_REP, ["quote", "won"]), { count: 1, value: 5 });
  assert.deepEqual(sumTotals(totals, "", ["quote"]), { count: 6, value: 115 });
});
