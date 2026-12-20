// AI Command Center phase 2: budgets, the number check, report parsing, the mock, and APEX/ATLAS facts
// (src/lib/agents/core.ts, src/lib/agents/facts.ts). No database, no AI. Run: npm test
import { test } from "node:test";
import assert from "node:assert/strict";
import {
  AGENT_DEFAULTS, AGENTS_CAN_ENABLE, budgetCheck, budgetUsedPct, checkReport, effectiveLevel, factsHash, mockReport, newThresholds, numbersIn, parseReport, systemPrompt,
  usageMicros, worstCaseMicros, type Fact,
} from "../src/lib/agents/core";
import { apexFacts, atlasFacts, crewOverlaps, stuckJobs, type OpsInput, type OpsVisit, type SalesSnapshot } from "../src/lib/agents/facts";

const DAY = 86_400_000, HOUR = 3_600_000;
const now = new Date("2026-12-16T19:00:00Z"); // noon Arizona, Dec 16 (exactly half the month gone)

test("agents can be switched on (David 2026-12-19), only APEX and ATLAS exist, levels capped at 2", () => {
  assert.equal(AGENTS_CAN_ENABLE, true);
  assert.equal(effectiveLevel(4), 2);
  assert.equal(effectiveLevel(1), 1);
  assert.equal(effectiveLevel(0), 2);
  assert.deepEqual(AGENT_DEFAULTS.map((a) => a.key), ["apex", "atlas"]);
});

test("cost: list prices per million tokens, cache reads at a tenth, writes at 1.25x", () => {
  assert.equal(usageMicros("claude-sonnet-5-5", { input: 1_000_000, output: 0, cacheRead: 0, cacheWrite: 0 }), 2_000_000);
  assert.equal(usageMicros("claude-sonnet-5-5", { input: 0, output: 100_000, cacheRead: 0, cacheWrite: 0 }), 1_000_000);
  assert.equal(usageMicros("claude-haiku-5-5", { input: 0, output: 0, cacheRead: 1_000_000, cacheWrite: 0 }), 10_000);
  assert.equal(usageMicros("claude-opus-5-5", { input: 0, output: 0, cacheRead: 0, cacheWrite: 1_000_000 }), 5_000_000);
  assert.throws(() => usageMicros("gpt-x", { input: 1, output: 1, cacheRead: 0, cacheWrite: 0 }));
  // 20k input at write price + 2k output on Sonnet = 20000*2*1.25 + 2000*10 = 70,000 micros = 7 cents
  assert.equal(worstCaseMicros("claude-sonnet-5-5", 20_000, 2_000), 70_000);
});

test("budget: company $0 = no calls; agent limit optional; refused when the worst case passes what's left", () => {
  const base = { agentBudgetUsd: 10, agentSpentMicros: 0, companyBudgetUsd: 50, companySpentMicros: 0 };
  assert.deepEqual(budgetCheck(base, 70_000), { ok: true });
  assert.deepEqual(budgetCheck({ ...base, agentBudgetUsd: 0, agentSpentMicros: 99_000_000 }, 1), { ok: true }, "no own limit: shares the company cap");
  assert.equal(budgetCheck({ ...base, companyBudgetUsd: 0 }, 1).ok, false);
  const a = budgetCheck({ ...base, agentSpentMicros: 9_950_000 }, 70_000);
  assert.equal(a.ok, false);
  assert.match((a as { reason: string }).reason, /\$0\.07.*\$0\.05 left/);
  const c = budgetCheck({ ...base, companySpentMicros: 49_990_000 }, 70_000);
  assert.match((c as { reason: string }).reason, /all agents together/);
  assert.equal(budgetUsedPct(8_000_000, 10), 80);
  assert.equal(budgetUsedPct(1, 0), null);
});

const facts: Fact[] = [
  { key: "sales.revenue", label: "Sales revenue so far in 2026-12", value: 84500.4, unit: "usd" },
  { key: "sales.closeRate", label: "Close rate this month", value: 31.3, unit: "pct" },
  { key: "stuck1", label: "Stuck job 1", value: "Job #1043 (Smith): 14 days in Materials Pending (limit 10)", unit: "text" },
];

test("numbers in text: money, percents, job numbers; month-day dates ignored", () => {
  assert.deepEqual(numbersIn("Revenue is $84,500 (31.3%), job #1043, install Dec 21 and 2026-12-22"), [84500, 31.3, 1043]);
});

test("number check: facts pass, invented numbers and unknown facts fail", () => {
  const good = { headline: "Revenue $84,500 so far.", items: [
    { label: "verified" as const, text: "Close rate is 31.3%.", facts: ["sales.closeRate"] },
    { label: "recommendation" as const, text: "Call the PM on job #1043, 14 days in Materials Pending.", facts: ["stuck1"] },
    { label: "missing" as const, text: "No crew hours are tracked.", facts: [] },
  ] };
  assert.deepEqual(checkReport(good, facts), []);
  const bad = { headline: "Revenue will reach $120,000.", items: [
    { label: "verified" as const, text: "Close rate rose 4 points.", facts: ["sales.closeRate", "made.up"] },
    { label: "verified" as const, text: "Things look fine.", facts: [] },
  ] };
  const p = checkReport(bad, facts);
  assert.equal(p.length, 4);
  assert.ok(p.some((x) => /120000/.test(x)) && p.some((x) => /the number 4 /.test(x)) && p.some((x) => /made\.up/.test(x)) && p.some((x) => /cites no fact/.test(x)));
});

test("report parsing: fenced JSON ok; bad labels or shapes rejected", () => {
  const r = parseReport('```json\n{"headline":"Hi","items":[{"label":"verified","text":"x","facts":["a"]}]}\n```');
  assert.equal(r.items[0].label, "verified");
  assert.throws(() => parseReport("no json here"));
  assert.throws(() => parseReport('{"headline":"Hi","items":[{"label":"guess","text":"x"}]}'), /isn't verified/);
  assert.throws(() => parseReport('{"headline":"","items":[]}'));
});

test("mock report always passes its own number check and needs no AI", () => {
  const def = AGENT_DEFAULTS[1];
  const f: Fact[] = [...facts, { key: "flag.stuck", label: "Jobs past their stage's day limit", value: 1, unit: "count" },
    { key: "missing.crewHours", label: "Crew capacity", value: "RyzeOS doesn't track planned crew hours yet.", unit: "text" }];
  const r = mockReport(def, f);
  assert.deepEqual(checkReport(r, f), []);
  assert.ok(r.items.some((i) => i.label === "recommendation") && r.items.some((i) => i.label === "missing"));
});

test("facts hash ignores order, changes with values", () => {
  assert.equal(factsHash([facts[0], facts[1]]), factsHash([facts[1], facts[0]]));
  assert.notEqual(factsHash(facts), factsHash([{ ...facts[0], value: 1 }, facts[1], facts[2]]));
});

const snap: SalesSnapshot = {
  month: "2026-12",
  sales: { revenue: 40000, sales: 8, avgSale: 5000, sits: 30, closeRate: 26.7 },
  reps: [{ id: "u1", name: "Ana", sits: 10, sales: 4, closeRate: 40, revenue: 20000 }, { id: "u2", name: "Ben", sits: 20, sales: 4, closeRate: 20, revenue: 20000 }],
  pipeline: { deals: 12, value: 90000 }, margin: { jobs: 8, margin: 38, floor: 35, below: 1 }, installs: { next7Jobs: 3, next7Value: 30000 },
  leads: { untouched: 2, cold: 1, atRisk: 3, atRiskValue: 25000 },
};

test("APEX facts: targets judged against pace, reps by sits, sales alerts only, missing targets listed", () => {
  const f = apexFacts(snap, [{ key: "revenue_month", userId: "", value: 100000 }, { key: "close_rate", userId: "", value: 30 }, { key: "close_rate", userId: "u1", value: 45 }],
    [{ id: "a1", rule: "discount_over_cap", severity: "warning", title: "Contract #5 discount 18%", link: "/x" }, { id: "a2", rule: "invoice_past_due", severity: "critical", title: "late", link: null }], now);
  const get = (k: string) => f.find((x) => x.key === k)?.value;
  assert.equal(get("pace.revenue_month"), 50000); // half the month gone
  assert.equal(get("status.revenue_month"), "behind"); // 40k vs 50k expected
  assert.equal(get("status.close_rate"), "below");
  assert.equal(get("rep1.name"), "Ben"); // most sits first
  assert.equal(get("rep2.closeTarget"), 45); // Ana's own target wins
  assert.equal(get("rep1.closeTarget"), 30); // Ben falls back to the company target
  assert.equal(get("flag.targetsBehind"), 2);
  assert.equal(get("flag.discounts"), 1);
  assert.equal(get("alert1"), "Contract #5 discount 18%");
  assert.equal(get("alert2"), undefined, "finance alerts are not APEX's");
  assert.match(String(get("missing.targets")), /Sales this month, Average sale/);
});

const visit = (id: string, crew: string[], start: Date, hours: number | null, extra: Partial<OpsVisit> = {}): OpsVisit =>
  ({ id, jobId: `j${id}`, jobNumber: Number(id.replace(/\D/g, "")) || 1, customer: `C${id}`, startAt: start, endAt: hours == null ? null : new Date(start.getTime() + hours * HOUR), allDay: false, crew, ...extra });

test("crew overlaps: same person on clashing visits; back-to-back and no-end visits handled", () => {
  const t = new Date("2026-12-17T15:00:00Z"); // 8 AM AZ
  const v = [
    visit("1", ["Joe", "Sam"], t, 4),
    visit("2", ["Joe"], new Date(t.getTime() + 2 * HOUR), 4), // overlaps Joe
    visit("3", ["Sam"], new Date(t.getTime() + 4 * HOUR), 2), // starts as 1 ends: fine
    visit("4", ["Lee"], t, null), // no end = 1 hour
    visit("5", ["Lee"], new Date(t.getTime() + 30 * 60_000), 1), // overlaps that hour
    visit("6", ["Max"], new Date("2026-12-18T15:00:00Z"), null, { allDay: true }),
    visit("7", ["Max"], new Date("2026-12-18T22:00:00Z"), 1), // same AZ day as the all-day visit
  ];
  const o = crewOverlaps(v).map((x) => `${x.crew}:${x.a.id}-${x.b.id}`);
  assert.deepEqual(o, ["Joe:1-2", "Lee:4-5", "Max:6-7"]);
});

test("stuck jobs: past the stage limit (default 10), On Hold never counts", () => {
  const job = (n: number, days: number, stageKey = "materials_pending", limit: number | null = null) =>
    ({ id: `j${n}`, number: n, customer: "C", stageKey, stageName: stageKey, staleAfterDays: limit, stageEnteredAt: new Date(now.getTime() - days * DAY), projectManager: null, contractValue: 0 });
  const s = stuckJobs([job(1, 11), job(2, 10), job(3, 30, "on_hold"), job(4, 6, "to_order", 5)], now);
  assert.deepEqual(s.map((x) => [x.j.number, x.days, x.limit]), [[1, 11, 10], [4, 6, 5]]);
});

test("ATLAS facts: installs, no PO, late PO, permits, owed; mock report passes the check", () => {
  const job = (n: number, extra = {}) => ({ id: `j${n}`, number: n, customer: `Cust${n}`, stageKey: "materials_ordered", stageName: "Materials ordered", staleAfterDays: null,
    stageEnteredAt: new Date(now.getTime() - 2 * DAY), projectManager: "Pat", contractValue: 10000, ...extra });
  const o: OpsInput = {
    now,
    jobs: [job(1), job(2, { projectManager: null }), job(3, { stageEnteredAt: new Date(now.getTime() - 20 * DAY) })],
    visits: [
      { id: "v1", jobId: "j1", jobNumber: 1, customer: "Cust1", startAt: new Date(now.getTime() + DAY), endAt: null, allDay: true, crew: ["Joe"] },
      { id: "v2", jobId: "j2", jobNumber: 2, customer: "Cust2", startAt: new Date(now.getTime() + 5 * DAY), endAt: null, allDay: true, crew: ["Joe"] },
    ],
    permits: [{ jobId: "j2", name: "HOA approval", status: "needed", submittedAt: null }, { jobId: "j3", name: "City permit", status: "submitted", submittedAt: new Date(now.getTime() - 20 * DAY) }],
    pos: [{ jobId: "j2", number: 77, status: "sent", neededBy: new Date(now.getTime() - DAY), vendor: "Ewing", deliveryNote: null }],
    owed: [{ jobId: "j9", number: 9, customer: "Cust9", invoiced: true, balance: 2500 }, { jobId: "j8", number: 8, customer: "Cust8", invoiced: false, balance: 0 }],
  };
  const f = atlasFacts(o);
  const get = (k: string) => f.find((x) => x.key === k)?.value;
  assert.equal(get("installs.next7Jobs"), 2);
  assert.equal(get("installs.next7Value"), 20000);
  assert.equal(get("flag.noPo"), 1); // j1 tomorrow, no PO; j2 is 5 days out
  assert.equal(get("flag.poLate"), 1);
  assert.equal(get("flag.permits"), 2); // HOA not submitted with install in 5 days + city permit waiting 20 days
  assert.equal(get("flag.stuck"), 1);
  assert.equal(get("flag.noPm"), 1);
  assert.equal(get("flag.crewClash"), 0);
  assert.equal(get("owed.total"), 2500);
  assert.equal(get("flag.notInvoiced"), 1);
  assert.match(String(get("stuck1")), /Job #3 \(Cust3\): 20 days in Materials ordered \(limit 10\)/);
  assert.match(String(get("polate1")), /PO #77 \(Ewing\)/);
  const r = mockReport(AGENT_DEFAULTS[1], f);
  assert.deepEqual(checkReport(r, f), []);
});

test("spending alerts: 50, 75, 90 and 100%, each once a month", () => {
  assert.deepEqual(newThresholds(49, []), []);
  assert.deepEqual(newThresholds(76, []), [50, 75]);
  assert.deepEqual(newThresholds(91, [50, 75]), [90]);
  assert.deepEqual(newThresholds(100, [50, 75, 90]), [100]);
  assert.deepEqual(newThresholds(100, [50, 75, 90, 100]), []);
});

test("prompt: memories, temporary end dates, the owner's corrections and the level rule", () => {
  const p = systemPrompt(AGENT_DEFAULTS[1], "Focus on Tucson.", 2,
    [{ text: "Materials must arrive 2 days before install.", kind: "permanent", expiresAt: null }, { text: "Joe is out this week.", kind: "temporary", expiresAt: new Date("2026-12-24T06:59:59Z") }],
    [{ verdict: "down", itemText: "Job #12 is stuck", note: "It's on hold on purpose" }]);
  assert.match(p, /Focus on Tucson/);
  assert.match(p, /Materials must arrive 2 days/);
  assert.match(p, /Joe is out this week\. \(until Dec 23\)/);
  assert.match(p, /Wrong or unhelpful: "Job #12 is stuck" Owner's note: It's on hold on purpose/);
  assert.match(p, /authority level is 2/);
  assert.match(systemPrompt(AGENT_DEFAULTS[0], "", 1), /authority level is 1.*Do not write recommendation items/);
});

test("number check accepts numbers the owner wrote in memories", () => {
  const r = { headline: "Materials late.", items: [{ label: "recommendation" as const, text: "Deliver 2 days before install, per your rule.", facts: ["sales.revenue"] }] };
  assert.equal(checkReport(r, facts).length, 1);
  assert.deepEqual(checkReport(r, facts, ["Materials must arrive 2 days before install."]), []);
});
