import test from "node:test";
import assert from "node:assert/strict";
import { BY_REP, NO_REP, onlyRep, payoutChoice, payoutReps, repSections } from "../src/lib/payout-sort";

const row = (n: number, id: string | null, name = "") => ({ n, job: { rep: id ? { id, name } : null } });
const rows = [row(9, "z", "Zed"), row(8, null), row(7, "a", "Amy"), row(6, "z", "Zed")];

test("reps are listed once, by name, with no sales rep last", () => {
  assert.deepEqual(payoutReps(rows).map((r) => r.id), ["a", "z", NO_REP]);
});

test("sorted by rep, each rep's jobs stay together in their own order", () => {
  assert.deepEqual(repSections(rows, BY_REP).map((s) => [s.name, s.rows.map((r) => r.n)]), [["Amy", [7]], ["Zed", [9, 6]], ["No sales rep", [8]]]);
  assert.deepEqual(repSections(rows, "").map((s) => [s.name, s.rows.map((r) => r.n)]), [[null, [9, 8, 7, 6]]]);
  assert.deepEqual(repSections([], ""), []);
});

test("one rep shows only their jobs, and a rep who is gone shows everyone", () => {
  assert.deepEqual(onlyRep(rows, "z").map((r) => r.n), [9, 6]);
  assert.deepEqual(onlyRep(rows, NO_REP).map((r) => r.n), [8]);
  assert.equal(onlyRep(rows, BY_REP).length, 4);
  assert.equal(payoutChoice("gone", payoutReps(rows)), "");
  assert.equal(payoutChoice("z", payoutReps(rows)), "z");
  assert.equal(payoutChoice(undefined, payoutReps(rows)), "");
});
