import { test } from "node:test";
import assert from "node:assert/strict";
import { canApproveDiscount, discountTier } from "../src/lib/discount-ladder";
import { rewritePolicy, rewriteText } from "../src/lib/academy-discount-policy";
import { ASM_COURSES } from "../src/lib/academy-curriculum/advanced";
import { SALES_COURSES } from "../src/lib/academy-curriculum/sales";

test("discount tiers: rep ≤10, manager >10–15, owner/admin >15", () => {
  assert.equal(discountTier(10, 10), "none");
  assert.equal(discountTier(10.01, 10), "manager");
  assert.equal(discountTier(15, 10), "manager");
  assert.equal(discountTier(15.01, 10), "owner");
  const rep = { canApprove: false, role: { key: "sales_rep", name: "Sales Rep" }, limit: 10 };
  const mod = { canApprove: true, role: { key: "sales_manager", name: "Sales Manager" }, limit: 10 };
  assert.equal(canApproveDiscount({ ...rep, percent: 10 }), true);
  assert.equal(canApproveDiscount({ ...rep, percent: 12 }), false);
  assert.equal(canApproveDiscount({ ...mod, percent: 15 }), true);
  assert.equal(canApproveDiscount({ ...mod, percent: 16 }), false);
  assert.equal(canApproveDiscount({ canApprove: true, role: { key: "owner", name: "Owner" }, limit: 10, percent: 20 }), true);
  assert.equal(canApproveDiscount({ canApprove: true, role: { key: "super_admin_mabc", name: "Super Admin" }, limit: 10, percent: 20 }), true);
  assert.equal(canApproveDiscount({ canApprove: true, role: { key: "general_manager", name: "Admin" }, limit: 10, percent: 20 }), false, "plain Admin stops at 15%");
});

test("policy rewrite: 7% rep authority becomes 10%, 15% is the MOD max, examples untouched", () => {
  assert.equal(rewriteText("Rep authority is 7%."), "Rep authority is 10%.");
  assert.match(rewriteText("Never go above 15%: nothing above 15%."), /above 15% only with David or a Super Admin/);
  assert.equal(rewriteText("| $30,000 | 7% | $2,100 |"), "| $30,000 | 7% | $2,100 |");
  assert.equal(rewriteText("You gave me 7%"), "You gave me 7%");
  // idempotent
  const once = rewriteText("Reps may discount up to 7% on their own; never above 15%.");
  assert.equal(rewriteText(once), once);
});

test("policy rewrite: rep-cap quiz moves the right answer to 10%", () => {
  const q = { q: "What is the rep discount cap?", choices: ["7%", "15%", "5%", "10%"], answer: 0 };
  const out = rewritePolicy({ quiz: [q] }).quiz[0];
  assert.equal(out.choices[out.answer], "10%");
  assert.deepEqual(q.choices, ["7%", "15%", "5%", "10%"], "input not mutated");
});

test("curriculum source already says 10% (rewrite is a no-op on it)", () => {
  for (const c of [...ASM_COURSES, ...SALES_COURSES]) {
    const lessons = c.modules.flatMap((m) => m.lessons);
    assert.deepEqual(rewritePolicy(lessons), lessons, c.key);
    for (const l of lessons) for (const q of ((l.quiz as { questions?: { q: string; choices: string[]; answer: number }[] } | undefined)?.questions ?? []))
      if (/rep(resentative)?('s)? (independent )?discount (cap|authority)/i.test(q.q)) assert.equal(q.choices[q.answer], "10%", q.q);
  }
});
