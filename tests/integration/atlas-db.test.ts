// Local-database test for ATLAS Phase 1 (src/lib/atlas): the shadow production board, the ATLAS agent facts (daily
// date fact, readiness facts, crew clashes by id), a free mock preview run, and versioned policy saves with stale-edit
// protection and rollback. Checks that nothing it does changes a job or sends anything. Deletes everything it made.
// Refuses anything but a local database. No AI call is made (mock provider, ANTHROPIC_API_KEY removed).
// Run:  DATABASE_URL=postgresql://…@localhost:5432/… node --require ./tests/integration/no-server-only.cjs --import tsx --test tests/integration/atlas-db.test.ts
import { test, before, after } from "node:test";
import assert from "node:assert/strict";

const url = process.env.DATABASE_URL ?? "";
const local = /@(localhost|127\.0\.0\.1)(:\d+)?\//.test(url);
delete process.env.ANTHROPIC_API_KEY;
const skip = !local && "needs a local DATABASE_URL";

let db: typeof import("../../src/lib/db").db;
const tag = `atlas-test-${Date.now()}`;
const H = 3_600_000;
const made = { customers: [] as string[], jobs: [] as string[], visits: [] as string[], crews: [] as string[], runs: [] as string[] };
let savedPolicy: unknown = undefined;
let ownerId = "";
let counts = { push: 0, chat: 0, texts: 0, customer: 0, notes: 0 };

before(async () => {
  if (skip) return;
  ({ db } = await import("../../src/lib/db"));
  savedPolicy = (await db.setting.findUnique({ where: { key: "atlas.policy" } }))?.value;
  await db.setting.deleteMany({ where: { key: "atlas.policy" } });
  ownerId = (await db.user.findFirstOrThrow({ where: { role: { key: "owner" } } })).id;
  const stage = await db.pipelineStage.findFirstOrThrow({ where: { pipeline: "PRODUCTION", key: "pre_production" } });
  const crew = await db.crewMember.create({ data: { name: `${tag} Crew` } });
  made.crews.push(crew.id);
  const start = new Date(Date.now() + 30 * H);
  let n = 990_000 + Math.floor(Math.random() * 9_000);
  for (let i = 0; i < 2; i++) {
    const c = await db.customer.create({ data: { displayName: `${tag} Customer ${i}` } });
    made.customers.push(c.id);
    const j = await db.job.create({ data: { number: n++, customerId: c.id, stageId: stage.id, contractValue: 20_000 } });
    made.jobs.push(j.id);
    // Both visits overlap and share one crew member → one double-booking.
    const v = await db.visit.create({ data: { jobId: j.id, status: "scheduled", startAt: start, endAt: new Date(start.getTime() + 6 * H), assignments: { create: { crewMemberId: crew.id } } } });
    made.visits.push(v.id);
  }
  counts = { push: await db.pushLog.count(), chat: await db.chatMessage.count(), texts: await db.textMessage.count(), customer: await db.customerMessage.count(), notes: await db.notification.count() };
});

after(async () => {
  if (skip) return;
  await db.agentReport.deleteMany({ where: { runId: { in: made.runs } } });
  await db.agentRun.deleteMany({ where: { id: { in: made.runs } } });
  await db.visitAssignment.deleteMany({ where: { visitId: { in: made.visits } } });
  await db.visit.deleteMany({ where: { id: { in: made.visits } } });
  await db.job.deleteMany({ where: { id: { in: made.jobs } } });
  await db.customer.deleteMany({ where: { id: { in: made.customers } } });
  await db.crewMember.deleteMany({ where: { id: { in: made.crews } } });
  await db.auditLog.deleteMany({ where: { entity: "atlas_policy", userId: ownerId, createdAt: { gte: new Date(Date.now() - H) } } });
  await db.setting.deleteMany({ where: { key: "atlas.policy" } });
  if (savedPolicy !== undefined) await db.setting.create({ data: { key: "atlas.policy", value: savedPolicy as object } });
  await db.$disconnect();
});

test("board: jobs with no contract are not ready (unknown signature, never passed)", { skip }, async () => {
  const { atlasBoard } = await import("../../src/lib/atlas/board");
  const b = await atlasBoard();
  const mine = b.rows.filter((r) => made.jobs.includes(r.id));
  assert.equal(mine.length, 2);
  for (const r of mine) {
    assert.equal(r.readiness.band, "not_ready");
    assert.equal(r.readiness.requirements.find((x) => x.key === "contract_signed")!.status, "unknown");
    assert.equal(r.readiness.requirements.find((x) => x.key === "crew_assigned")!.status, "met");
    assert.equal(r.margin.band, "unknown");
  }
  assert.equal(b.upcoming.filter((r) => made.jobs.includes(r.id)).length, 2);
  assert.equal(b.policyVersion, 0);
});

test("ATLAS facts: date fact, readiness facts, crew clash found by id", { skip }, async () => {
  const { agentInput } = await import("../../src/lib/agents/data");
  const input = await agentInput("atlas", null);
  const get = (k: string) => input.facts.find((f) => f.key === k)?.value;
  assert.ok(typeof get("briefing.day") === "string");
  assert.ok(Number(get("flag.blockedSoon")) >= 2);
  assert.ok(Number(get("flag.crewClash")) >= 1);
  assert.ok(input.facts.some((f) => f.key.startsWith("clash") && String(f.value).includes(`${tag} Crew`)));
  await assert.rejects(() => agentInput("ledger" as never, null), /Unknown agent/);
});

test("free ATLAS preview passes the number check and changes nothing", { skip }, async () => {
  const runner = await import("../../src/lib/agents/runner");
  const before = await db.job.findMany({ where: { id: { in: made.jobs } }, select: { id: true, stageId: true, updatedAt: true } });
  const r = await runner.runAgent("atlas", { trigger: "preview", userId: ownerId });
  made.runs.push(r.runId);
  assert.equal(r.status, "ok", r.reason ?? "");
  const after = await db.job.findMany({ where: { id: { in: made.jobs } }, select: { id: true, stageId: true, updatedAt: true } });
  assert.deepEqual(after, before);
  assert.equal(await db.pushLog.count(), counts.push);
  assert.equal(await db.chatMessage.count(), counts.chat);
  assert.equal(await db.textMessage.count(), counts.texts);
  assert.equal(await db.customerMessage.count(), counts.customer);
  assert.equal(await db.notification.count(), counts.notes);
});

test("policy: versioned saves, invalid rejected, stale edit refused, rollback is a new version", { skip }, async () => {
  const store = await import("../../src/lib/atlas/policy-store");
  const { DEFAULT_POLICY } = await import("../../src/lib/atlas/policy");
  const me = { id: ownerId, name: "Owner" };
  const p1 = JSON.parse(JSON.stringify(DEFAULT_POLICY));
  p1.calendar.holidays = ["2026-12-25"];
  const s1 = await store.savePolicy(p1, "Add Christmas", me, 0);
  assert.deepEqual(s1, { ok: true, version: 1 });
  const bad = JSON.parse(JSON.stringify(DEFAULT_POLICY)); bad.margin.healthy = 70;
  const s2 = await store.savePolicy(bad, "oops", me, 1);
  assert.equal(s2.ok, false);
  const stale = await store.savePolicy(p1, "late edit", me, 0);
  assert.equal(stale.ok, false);
  assert.match((stale as { errors: string[] }).errors[0], /while you were editing/);
  const on = JSON.parse(JSON.stringify(DEFAULT_POLICY)); on.flags.customerMessages = true;
  assert.equal((await store.savePolicy(on, "turn on", me, 1)).ok, false);
  const rb = await store.rollbackPolicy(0, me);
  assert.deepEqual(rb, { ok: true, version: 2 });
  const active = await store.activePolicy();
  assert.equal(active.version, 2);
  assert.deepEqual(active.policy.calendar.holidays, []);
  assert.equal((await store.policyHistory()).length, 2);
  assert.equal(await db.auditLog.count({ where: { entity: "atlas_policy", userId: ownerId, createdAt: { gte: new Date(Date.now() - H) } } }), 2);
});
