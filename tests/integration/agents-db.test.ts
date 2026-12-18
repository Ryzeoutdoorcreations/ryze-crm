// Local-database test for the AI agent runner (src/lib/agents/runner.ts): Stop all, the off switch, budgets, skip on
// unchanged facts, the number check, errors and the run log. The AI is always a stand-in (mock or fake provider):
// no network call is made and ANTHROPIC_API_KEY is removed for the run. Leaves the agents OFF with $0 budgets.
// Refuses to run against anything but a local database.
// Run:  DATABASE_URL=postgresql://…@localhost:5432/… node --require ./tests/integration/no-server-only.cjs --import tsx --test tests/integration/agents-db.test.ts
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import type { Provider, ProviderRequest } from "../../src/lib/agents/providers";

const url = process.env.DATABASE_URL ?? "";
const local = /@(localhost|127\.0\.0\.1)(:\d+)?\//.test(url);
delete process.env.ANTHROPIC_API_KEY;
const skip = !local && "needs a local DATABASE_URL";

let db: typeof import("../../src/lib/db").db;
let runner: typeof import("../../src/lib/agents/runner");
let core: typeof import("../../src/lib/agents/core");
const runIds: string[] = [];
let counts = { push: 0, notes: 0, chat: 0, texts: 0, customer: 0 };

/** A pretend Claude: answers with a report built from the facts (or a bad one), and counts its calls. */
function fake(mode: "good" | "invent" | "throw", usage = { input: 3000, output: 500, cacheRead: 0, cacheWrite: 0 }) {
  const p: Provider & { calls: number } = {
    id: "anthropic", mocked: false, calls: 0,
    async complete(req: ProviderRequest) {
      p.calls++;
      if (mode === "throw") throw new Error("pretend outage");
      const r = core.mockReport(req.def, req.facts);
      if (mode === "invent") r.items.push({ label: "recommendation", text: "Revenue will hit $987,654 next month.", facts: [] });
      return { text: JSON.stringify(r), usage, model: req.model };
    },
  };
  return p;
}
const setStop = (v: number) => db.setting.upsert({ where: { key: "agents.stopAll" }, update: { value: v }, create: { key: "agents.stopAll", value: v } });
const setCompany = (v: number) => db.setting.upsert({ where: { key: "agents.monthlyBudget" }, update: { value: v }, create: { key: "agents.monthlyBudget", value: v } });
const track = <T extends { runId: string }>(r: T) => { runIds.push(r.runId); return r; };

before(async () => {
  if (!local) return;
  db = (await import("../../src/lib/db")).db;
  runner = await import("../../src/lib/agents/runner");
  core = await import("../../src/lib/agents/core");
  await runner.ensureAgents();
  await setStop(0);
  counts = { push: await db.pushLog.count(), notes: await db.notification.count(), chat: await db.chatMessage.count(), texts: await db.textMessage.count(), customer: await db.customerMessage.count() };
});

after(async () => {
  if (!local) return;
  await db.agentReport.deleteMany({ where: { runId: { in: runIds } } });
  await db.agentRun.deleteMany({ where: { id: { in: runIds } } });
  await db.auditLog.deleteMany({ where: { entity: "agent", createdAt: { gte: new Date(Date.now() - 3600_000) } } }).catch(() => undefined);
  await db.agent.updateMany({ data: { enabled: false, monthlyBudgetUsd: 0 } });
  await setCompany(0);
  await setStop(0);
  await db.$disconnect();
});

test("free mock preview works while the agent is off: report saved, $0, no AI", { skip }, async () => {
  for (const key of ["apex", "atlas"] as const) {
    const r = track(await runner.runAgent(key, { trigger: "preview", userId: null }));
    assert.equal(r.status, "ok", r.reason ?? "");
    const run = await db.agentRun.findUnique({ where: { id: r.runId } });
    assert.equal(run?.mocked, true);
    assert.equal(run?.costMicros, 0);
    const rep = await db.agentReport.findUnique({ where: { runId: r.runId } });
    assert.equal(rep?.passed, true);
    assert.ok((rep?.facts as unknown[]).length > 5);
  }
});

test("a real run is refused while the agent is off, and Stop all refuses even previews", { skip }, async () => {
  const p = fake("good");
  const off = track(await runner.runAgent("apex", { trigger: "manual", userId: null, provider: p }));
  assert.equal(off.status, "refused");
  assert.match(off.reason!, /APEX is off/);
  await setStop(1);
  const stopped = track(await runner.runAgent("atlas", { trigger: "preview", userId: null }));
  assert.equal(stopped.status, "refused");
  assert.match(stopped.reason!, /Stop all agents/);
  await setStop(0);
  assert.equal(p.calls, 0, "the AI was never called");
});

test("budgets: $0 refuses before any call; with money it runs, costs are logged, unchanged facts are skipped", { skip }, async () => {
  await db.agent.update({ where: { key: "apex" }, data: { enabled: true, monthlyBudgetUsd: 0 } });
  await setCompany(5);
  const p = fake("good");
  const zero = track(await runner.runAgent("apex", { trigger: "manual", userId: null, provider: p, canEnable: true }));
  assert.equal(zero.status, "refused");
  assert.match(zero.reason!, /budget is \$0/);
  assert.equal(p.calls, 0);

  await db.agent.update({ where: { key: "apex" }, data: { monthlyBudgetUsd: 1 } });
  const ok = track(await runner.runAgent("apex", { trigger: "manual", userId: null, provider: p, canEnable: true }));
  assert.equal(ok.status, "ok", ok.reason ?? "");
  assert.equal(p.calls, 1);
  const run = await db.agentRun.findUnique({ where: { id: ok.runId } });
  // Sonnet: 3000 in x $2 + 500 out x $10 per million = 6000 + 5000 micros
  assert.equal(run?.costMicros, 11_000);
  assert.equal(run?.mocked, false);
  assert.ok(run?.inputHash && run.snapshotId);

  const again = track(await runner.runAgent("apex", { trigger: "manual", userId: null, provider: p, canEnable: true }));
  assert.equal(again.status, "skipped");
  assert.equal(p.calls, 1, "unchanged facts are not sent again");
});

test("budget nearly used up: a run whose worst case passes what's left is refused", { skip }, async () => {
  await db.agent.update({ where: { key: "atlas" }, data: { enabled: true, monthlyBudgetUsd: 0.02 } });
  const filler = await db.agentRun.create({ data: { agentKey: "atlas", trigger: "manual", status: "ok", provider: "anthropic", model: "claude-haiku-5-5", costMicros: 19_990 } });
  runIds.push(filler.id);
  const p = fake("good");
  const r = track(await runner.runAgent("atlas", { trigger: "manual", userId: null, provider: p, canEnable: true }));
  assert.equal(r.status, "refused");
  assert.match(r.reason!, /left this month/);
  assert.equal(p.calls, 0);
  await db.agentRun.delete({ where: { id: filler.id } });
});

test("a report with an invented number is rejected and kept as not passed; an outage is logged as an error", { skip }, async () => {
  await db.agent.update({ where: { key: "atlas" }, data: { enabled: true, monthlyBudgetUsd: 1 } });
  const bad = track(await runner.runAgent("atlas", { trigger: "manual", userId: null, provider: fake("invent"), canEnable: true }));
  assert.equal(bad.status, "rejected");
  assert.match(bad.reason!, /987654/);
  const rep = await db.agentReport.findUnique({ where: { runId: bad.runId } });
  assert.equal(rep?.passed, false);
  const down = track(await runner.runAgent("atlas", { trigger: "manual", userId: null, provider: fake("throw"), canEnable: true }));
  assert.equal(down.status, "error");
  assert.match(down.reason!, /pretend outage/);
});

test("nothing was sent to anyone, and agents are left off", { skip }, async () => {
  assert.equal(await db.pushLog.count(), counts.push, "no phone alerts");
  assert.equal(await db.notification.count(), counts.notes, "no bell notifications");
  assert.equal(await db.chatMessage.count(), counts.chat, "no team messages");
  assert.equal(await db.textMessage.count(), counts.texts, "no texts");
  assert.equal(await db.customerMessage.count(), counts.customer, "no customer emails or texts");
  await db.agent.updateMany({ data: { enabled: false, monthlyBudgetUsd: 0 } });
  assert.equal(await db.agent.count({ where: { enabled: true } }), 0);
});
