// ATLAS Phase 1 (package v1.0, 2026-12-20): policy validation, margin and readiness bands, shadow readiness checks,
// business-hour deadlines and crew clashes by id. Pure functions, no database.
import { test } from "node:test";
import assert from "node:assert/strict";
import { DEFAULT_POLICY, erosionPts, grossMargin, marginBand, readinessBand, validatePolicy, withDefaults, type AtlasPolicy } from "../src/lib/atlas/policy";
import { evaluateJob, type ReadinessJob } from "../src/lib/atlas/readiness";
import { addBusinessDays, addBusinessHours, businessMinutesBetween } from "../src/lib/atlas/business-time";
import { readinessFacts } from "../src/lib/atlas/facts";
import { crewOverlaps, type OpsVisit } from "../src/lib/agents/facts";

const clone = (): AtlasPolicy => JSON.parse(JSON.stringify(DEFAULT_POLICY));

test("defaults are valid and match the approved package", () => {
  assert.deepEqual(validatePolicy(DEFAULT_POLICY), []);
  assert.deepEqual(DEFAULT_POLICY.margin, { excellent: 60, healthy: 50, atRisk: 45, highRisk: 40, erosionTargetPts: 3, reconcileBusinessDays: 5 });
  assert.equal(DEFAULT_POLICY.ack.P1, 0);
  assert.ok(Object.values(DEFAULT_POLICY.flags).every((v) => v === false));
});

test("T28: overlapping bands, fast P5, bad calendar and switched-on flags are rejected", () => {
  const p = clone(); p.margin.healthy = 65;
  assert.ok(validatePolicy(p).some((e) => /in order/.test(e)));
  const q = clone(); q.readiness.atRisk = 95;
  assert.ok(validatePolicy(q).some((e) => /Readiness bands/.test(e)));
  const r = clone(); r.ack.P1 = 2;
  assert.ok(validatePolicy(r).some((e) => /P1 must be immediate/.test(e)));
  const s = clone(); s.ack.P4 = 0.5;
  assert.ok(validatePolicy(s).some((e) => /P4 can't be faster than P3/.test(e)));
  const t = clone(); t.calendar.start = "18:00";
  assert.ok(validatePolicy(t).some((e) => /Work hours/.test(e)));
  const u = clone(); u.calendar.holidays = ["Dec 25"];
  assert.ok(validatePolicy(u).some((e) => /Holidays/.test(e)));
  const v = clone(); v.flags.level4Actions = true;
  assert.ok(validatePolicy(v).some((e) => /can't be switched on/.test(e)));
  // Older saved policies missing new fields get the defaults.
  assert.deepEqual(withDefaults({ margin: { excellent: 70 } }).margin.healthy, 50);
});

test("T09: margin math and unknowns", () => {
  assert.equal(grossMargin(25_000, 10_000), 60);
  assert.equal(grossMargin(25_000, 12_500), 50);
  assert.equal(erosionPts(60, 50), 10);
  assert.equal(grossMargin(0, 10_000), null);
  assert.equal(grossMargin(null, 10_000), null);
  assert.equal(grossMargin(25_000, null), null);
  assert.equal(erosionPts(null, 50), null);
});

test("T10: margin band boundaries 40/45/50/60", () => {
  assert.equal(marginBand(60), "excellent");
  assert.equal(marginBand(59.99), "healthy");
  assert.equal(marginBand(50), "healthy");
  assert.equal(marginBand(49.9), "at_risk");
  assert.equal(marginBand(45), "at_risk");
  assert.equal(marginBand(44.99), "high_risk");
  assert.equal(marginBand(40), "high_risk");
  assert.equal(marginBand(39.99), "critical");
  assert.equal(marginBand(null), "unknown");
  assert.equal(marginBand(NaN), "unknown");
});

test("readiness bands: critical always not ready, no denominator unknown", () => {
  assert.equal(readinessBand(100, false), "ready");
  assert.equal(readinessBand(90, false), "conditional");
  assert.equal(readinessBand(89.9, false), "at_risk");
  assert.equal(readinessBand(75, false), "at_risk");
  assert.equal(readinessBand(74.9, false), "not_ready");
  assert.equal(readinessBand(99, true), "not_ready");
  assert.equal(readinessBand(null, false), "unknown");
});

const now = new Date("2026-12-21T15:00:00Z"); // Mon 8 AM Arizona
const base = (over: Partial<ReadinessJob> = {}): ReadinessJob => ({
  id: "j1", number: 1001, customer: "Test Customer", stageKey: "pre_production", stageName: "Pre-Production", projectManager: "Pat", salesRep: "Rae",
  contract: { id: "c1", number: 501, status: "signed", paymentMethod: "card", depositOk: true, financingOk: true },
  quote: { status: "converted", workDescription: "Turf in back yard" }, hasAddress: true, sitePhotos: 2, costsKnown: true,
  nextVisit: { id: "v1", startAt: new Date(now.getTime() + 30 * 3_600_000), crewIds: ["crew1"] },
  pos: [{ number: 7, status: "received", deliveryNote: null }], permits: [], changeOrders: [], ...over,
});

test("a fully documented job is ready at 100%; permits with no record don't count", () => {
  const r = evaluateJob(base(), now);
  assert.equal(r.score, 100);
  assert.equal(r.band, "ready");
  assert.equal(r.criticalBlocked, false);
  assert.equal(r.requirements.find((x) => x.key === "permits")!.status, "na");
  assert.equal(r.installWithinHours, 30);
});

test("T02: missing signature and deposit are critical blockers owned by the rep; no fabricated evidence", () => {
  const r = evaluateJob(base({ contract: { id: "c1", number: 501, status: "sent", paymentMethod: "card", depositOk: false, financingOk: true } }), now);
  assert.equal(r.criticalBlocked, true);
  assert.equal(r.band, "not_ready");
  const sig = r.requirements.find((x) => x.key === "contract_signed")!;
  assert.equal(sig.status, "unmet");
  assert.match(sig.owner, /Sales rep \(Rae\)/);
  // Deposit can't be judged without a signature: unknown, not passed.
  assert.equal(r.requirements.find((x) => x.key === "deposit")!.status, "unknown");
  // No contract at all: unknown, never met (a won stage is not a signature).
  const n = evaluateJob(base({ contract: null }), now);
  assert.equal(n.requirements.find((x) => x.key === "contract_signed")!.status, "unknown");
  assert.equal(n.criticalBlocked, true);
});

test("T03: a critical blocker wins over a high score", () => {
  // Everything met except a critical permit: 13 of 14 met = 92.9%, still not ready.
  const r = evaluateJob(base({ permits: [{ kind: "city", name: "City permit", status: "submitted" }], changeOrders: [{ number: 3, status: "approved" }] }), now);
  assert.ok(r.score! > 90);
  assert.equal(r.band, "not_ready");
  assert.equal(r.blockers[0].key, "permits");
});

test("financing: approval needed only on financed jobs; materials unknown without a PO; short delivery blocks", () => {
  const f = evaluateJob(base({ contract: { id: "c1", number: 501, status: "signed", paymentMethod: "financing", depositOk: true, financingOk: false } }), now);
  assert.equal(f.requirements.find((x) => x.key === "financing")!.status, "unmet");
  assert.equal(evaluateJob(base(), now).requirements.find((x) => x.key === "financing")!.status, "na");
  assert.equal(evaluateJob(base({ pos: [] }), now).requirements.find((x) => x.key === "materials")!.status, "unknown");
  const short = evaluateJob(base({ pos: [{ number: 9, status: "issue", deliveryNote: "40 sq ft short" }] }), now).requirements.find((x) => x.key === "materials")!;
  assert.equal(short.status, "unmet");
  assert.match(short.evidence, /40 sq ft short/);
  assert.equal(evaluateJob(base({ nextVisit: { id: "v1", startAt: new Date(now.getTime() + 3_600_000), crewIds: [] } }), now).criticalBlocked, true);
});

test("no install booked: only handoff items are scored", () => {
  const r = evaluateJob(base({ nextVisit: null }), now);
  assert.ok(r.requirements.every((x) => x.group === "handoff"));
  assert.equal(r.installWithinHours, null);
  assert.equal(r.score, 100);
});

test("T06: business hours skip nights, weekends and holidays; P1 is immediate", () => {
  const cal = { ...DEFAULT_POLICY.calendar, holidays: ["2026-12-25"] };
  const fri4pm = new Date("2026-12-18T23:00:00Z"); // Fri 4 PM Arizona
  // 4 business hours from Fri 4 PM = 1 h Fri + 3 h Mon → Mon 10 AM Arizona = 17:00Z.
  assert.equal(addBusinessHours(fri4pm, 4, cal).toISOString(), "2026-12-21T17:00:00.000Z");
  // Thu Dec 24 4 PM + 2 h: Fri 25 is a holiday, weekend skipped → Mon Dec 28 8 AM (15:00Z).
  assert.equal(addBusinessHours(new Date("2026-12-24T23:00:00Z"), 2, cal).toISOString(), "2026-12-28T15:00:00.000Z");
  // Saturday night before Phoenix midnight counts from Monday open.
  assert.equal(addBusinessHours(new Date("2026-12-20T06:30:00Z"), 1, cal).toISOString(), "2026-12-21T15:00:00.000Z");
  assert.equal(addBusinessHours(fri4pm, 0, cal).getTime(), fri4pm.getTime());
  assert.equal(addBusinessDays(fri4pm, 1, cal).toISOString(), "2026-12-21T23:00:00.000Z"); // 10 h = 1 h Fri + 9 h Mon → Mon 4 PM
  assert.equal(businessMinutesBetween(fri4pm, new Date("2026-12-21T17:00:00Z"), cal), 240);
  assert.throws(() => addBusinessHours(fri4pm, 1, { ...cal, workdays: [] }));
});

test("T07: crew clashes by id, not name", () => {
  const t = new Date("2026-12-22T15:00:00Z");
  const v = (id: string, crew: string[], crewIds?: string[]): OpsVisit => ({ id, jobId: `j${id}`, jobNumber: 1, customer: "C", startAt: t, endAt: new Date(t.getTime() + 4 * 3_600_000), allDay: false, crew, crewIds });
  // Two different people both called "Joe": no clash.
  assert.equal(crewOverlaps([v("a", ["Joe"], ["c1"]), v("b", ["Joe"], ["c2"])]).length, 0);
  // Same person: clash.
  assert.equal(crewOverlaps([v("a", ["Joe"], ["c1"]), v("b", ["Joe"], ["c1"])]).length, 1);
  // Old callers without ids still group by name.
  assert.equal(crewOverlaps([v("a", ["Joe"]), v("b", ["Joe"])]).length, 1);
});

test("readiness facts count shadow blockers and margin bands", () => {
  const blocked = { ...base({ id: "j2", number: 1002, contract: null }), readiness: evaluateJob(base({ contract: null }), now), margin: { pct: null, band: "unknown" as const } };
  const ok = { ...base(), readiness: evaluateJob(base(), now), margin: { pct: 38, band: marginBand(38) } };
  const f = readinessFacts({ asOf: now, policyVersion: 0, rows: [blocked, ok], upcoming: [blocked, ok], handoff: [blocked, ok] });
  const get = (k: string) => f.find((x) => x.key === k)?.value;
  assert.equal(get("flag.blockedSoon"), 1);
  assert.equal(get("ready.ready"), 1);
  assert.equal(get("flag.handoffGaps"), 1);
  assert.equal(get("margin.critical"), 1);
  assert.equal(get("margin.unknown"), 1);
  assert.match(String(get("blocked1")), /signed contract/);
});
