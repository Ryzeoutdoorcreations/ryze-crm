// Local-database test for the AI agent runner, memory and feedback (src/lib/agents/runner.ts, memory.ts): Stop all, the
// off switch, the $50 hard cap with runs in progress counted, skip on unchanged facts, teaching makes the next run go,
// spending alerts at 50/75/90/100% once each, the number check, level 1, errors, memory versions and feedback rules.
// The AI is always a stand-in (mock or fake provider): no network call is made and ANTHROPIC_API_KEY is removed.
// Puts agent settings back the way they were. Refuses to run against anything but a local database.
// Run:  DATABASE_URL=postgresql://…@localhost:5432/… node --require ./tests/integration/no-server-only.cjs --import tsx --test tests/integration/agents-db.test.ts
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import type { Provider, ProviderRequest } from "../../src/lib/agents/providers";

const url = process.env.DATABASE_URL ?? "";
const local = /@(localhost|127\.0\.0\.1)(:\d+)?\//.test(url);
delete process.env.ANTHROPIC_API_KEY;
delete process.env.NETLIFY;
const skip = !local && "needs a local DATABASE_URL";

let db: typeof import("../../src/lib/db").db;
let runner: typeof import("../../src/lib/agents/runner");
let core: typeof import("../../src/lib/agents/core");
let memory: typeof import("../../src/lib/agents/memory");
const runIds: string[] = [];
const memoryIds: string[] = [];
let saved: { key: string; enabled: boolean; schedule: string | null; monthlyBudgetUsd: number; authorityLevel: number; instructions: string }[] = [];
let savedSettings: { key: string; value: unknown }[] = [];
let movedRuns: string[] = [];
let counts = { push: 0, chat: 0, texts: 0, customer: 0 };

/** A pretend Claude: a report built from the facts (or a bad one), counting its calls. */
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
const setSetting = (key: string, v: unknown) => db.setting.upsert({ where: { key }, update: { value: v as object }, create: { key, value: v as object } });
const track = <T extends { runId: string }>(r: T) => { runIds.push(r.runId); return r; };
const real = (key: "apex" | "atlas", p: Provider) => runner.runAgent(key, { trigger: "manual", userId: null, provider: p }).then(track);

before(async () => {
  if (!local) return;
  db = (await import("../../src/lib/db")).db;
  runner = await import("../../src/lib/agents/runner");
  core = await import("../../src/lib/agents/core");
  memory = await import("../../src/lib/agents/memory");
  await runner.ensureAgents();
  saved = await db.agent.findMany({ select: { key: true, enabled: true, schedule: true, monthlyBudgetUsd: true, authorityLevel: true, instructions: true } });
  savedSettings = await db.setting.findMany({ where: { key: { in: ["agents.stopAll", "agents.monthlyBudget", "agents.alertsSent"] } }, select: { key: true, value: true } });
  await setSetting("agents.stopAll", 0);
  await setSetting("agents.monthlyBudget", 50);
  await db.setting.deleteMany({ where: { key: "agents.alertsSent" } });
  await db.agent.updateMany({ data: { enabled: true, monthlyBudgetUsd: 0, authorityLevel: 2, instructions: "" } });
  // Earlier local runs this month would count against the cap: park them in the past for the test, put back after.
  movedRuns = (await db.agentRun.findMany({ where: { startedAt: { gte: runner.monthStartAz() } }, select: { id: true } })).map((r) => r.id);
  await db.agentRun.updateMany({ where: { id: { in: movedRuns } }, data: { startedAt: new Date("2000-01-01T00:00:00Z") } });
  counts = { push: await db.pushLog.count(), chat: await db.chatMessage.count(), texts: await db.textMessage.count(), customer: await db.customerMessage.count() };
});

after(async () => {
  if (!local) return;
  const reports = (await db.agentReport.findMany({ where: { runId: { in: runIds } }, select: { id: true } })).map((r) => r.id);
  await db.agentFeedback.deleteMany({ where: { reportId: { in: reports } } });
  await db.agentReport.deleteMany({ where: { runId: { in: runIds } } });
  await db.agentRun.deleteMany({ where: { id: { in: runIds } } });
  await db.agentRun.updateMany({ where: { id: { in: movedRuns } }, data: { startedAt: new Date() } });
  await db.agentMemory.deleteMany({ where: { id: { in: memoryIds } } });
  await db.notification.deleteMany({ where: { kind: "agent", createdAt: { gte: new Date(Date.now() - 3600_000) } } });
  for (const a of saved) await db.agent.update({ where: { key: a.key }, data: a });
  await db.setting.deleteMany({ where: { key: { in: ["agents.stopAll", "agents.monthlyBudget", "agents.alertsSent"] } } });
  for (const s of savedSettings) await db.setting.create({ data: { key: s.key, value: s.value as object } });
  await db.$disconnect();
});

test("free preview: report saved, $0, no AI", { skip }, async () => {
  for (const key of ["apex", "atlas"] as const) {
    const r = track(await runner.runAgent(key, { trigger: "preview", userId: null }));
    assert.equal(r.status, "ok", r.reason ?? "");
    const run = await db.agentRun.findUnique({ where: { id: r.runId } });
    assert.equal(run?.mocked, true);
    assert.equal(run?.costMicros, 0);
    assert.equal((await db.agentReport.findUnique({ where: { runId: r.runId } }))?.passed, true);
  }
});

test("off agent, Stop all and a $0 limit are refused before any AI call", { skip }, async () => {
  const p = fake("good");
  await db.agent.update({ where: { key: "apex" }, data: { enabled: false } });
  const off = await real("apex", p);
  assert.equal(off.status, "refused");
  assert.match(off.reason!, /APEX is off/);
  await db.agent.update({ where: { key: "apex" }, data: { enabled: true } });
  await setSetting("agents.stopAll", 1);
  assert.match((await real("apex", p)).reason!, /Stop all agents/);
  await setSetting("agents.stopAll", 0);
  await setSetting("agents.monthlyBudget", 0);
  assert.match((await real("apex", p)).reason!, /limit for all agents is \$0/);
  await setSetting("agents.monthlyBudget", 50);
  assert.equal(p.calls, 0);
});

test("a real run costs what Claude used; same facts are skipped; teaching the agent makes the next run go", { skip }, async () => {
  const p = fake("good");
  const ok = await real("apex", p);
  assert.equal(ok.status, "ok", ok.reason ?? "");
  const run = await db.agentRun.findUnique({ where: { id: ok.runId } });
  assert.equal(run?.costMicros, 11_000); // Sonnet: 3000 in x $2 + 500 out x $10 per million
  assert.equal(run?.reservedMicros, 0);
  assert.equal(run?.request, null, "the request is cleared after the run");
  assert.equal((await real("apex", p)).status, "skipped");
  assert.equal(p.calls, 1);
  const m = await memory.addMemory("apex", { text: "Close rate goal is 35%.", kind: "permanent", expiresAt: null }, null);
  memoryIds.push(m.id);
  assert.equal((await real("apex", p)).status, "ok", "new memory = new instructions, so it runs again");
  assert.equal(p.calls, 2);
});

test("hard cap: runs in progress hold their worst case; nothing passes the limit", { skip }, async () => {
  await setSetting("agents.monthlyBudget", 0.2);
  const a = await runner.prepareRun("atlas", { trigger: "manual", userId: null, provider: fake("good") });
  assert.ok("runId" in a, "first run starts");
  const id = (a as { runId: string }).runId;
  runIds.push(id);
  const held = await db.agentRun.findUniqueOrThrow({ where: { id } });
  assert.ok(held.reservedMicros > 0 && held.status === "running");
  assert.ok((await runner.agentSpend()).byAgent.atlas >= held.reservedMicros);
  const dup = await runner.prepareRun("atlas", { trigger: "manual", userId: null, provider: fake("good") });
  assert.ok("done" in dup && dup.done.status === "skipped", "same facts already in progress");
  runIds.push((dup as { done: { runId: string } }).done.runId);
  const fin = await runner.finishRun(id, { text: JSON.stringify({ headline: "Fine.", items: [{ label: "missing", text: "Nothing.", facts: [] }] }),
    usage: { input: 100, output: 50, cacheRead: 0, cacheWrite: 0 }, model: "claude-haiku-5-5" });
  assert.equal(fin.status, "ok");
  assert.equal((await db.agentRun.findUniqueOrThrow({ where: { id } })).reservedMicros, 0);
  assert.equal((await runner.finishRun(id, { error: "late duplicate" })).status, "ok", "a second finish changes nothing");
  const filler = await db.agentRun.create({ data: { agentKey: "atlas", trigger: "manual", status: "ok", provider: "anthropic", model: "claude-haiku-5-5", costMicros: 199_000 } });
  runIds.push(filler.id);
  memoryIds.push((await memory.addMemory("atlas", { text: "Check permits first.", kind: "permanent", expiresAt: null }, null)).id);
  const p = fake("good");
  const over = await real("atlas", p);
  assert.equal(over.status, "refused");
  assert.match(over.reason!, /left this month/);
  assert.equal(p.calls, 0);
});

test("spending alerts reach the Owner once per level", { skip }, async () => {
  const owner = await db.user.findFirst({ where: { active: true, role: { key: "owner" } } });
  assert.ok(owner, "the seed has an owner");
  await runner.spendingAlerts(); // over $0.20 spent: every level crossed (some may have gone out when a run finished)
  const sent = await db.setting.findUnique({ where: { key: "agents.alertsSent" } });
  assert.deepEqual((sent?.value as { sent: number[] }).sent.sort((a, b) => a - b), [50, 75, 90, 100]);
  const titles = (await db.notification.findMany({ where: { kind: "agent", userId: owner!.id, createdAt: { gte: new Date(Date.now() - 600_000) } } })).map((n) => n.title);
  assert.ok(titles.some((t) => /paused: monthly limit reached/.test(t)), titles.join(" | "));
  assert.deepEqual(await runner.spendingAlerts(), [], "not sent twice");
  await setSetting("agents.monthlyBudget", 50);
});

test("invented numbers are rejected; level 1 keeps no recommendations; outages are errors", { skip }, async () => {
  await db.agent.update({ where: { key: "atlas" }, data: { instructions: "Version 2" } });
  const bad = await real("atlas", fake("invent"));
  assert.equal(bad.status, "rejected");
  assert.match(bad.reason!, /987654/);
  assert.equal((await db.agentReport.findUnique({ where: { runId: bad.runId } }))?.passed, false);
  await db.agent.update({ where: { key: "atlas" }, data: { authorityLevel: 1, instructions: "Version 3" } });
  const l1 = await real("atlas", fake("good"));
  assert.equal(l1.status, "ok", l1.reason ?? "");
  const items = (await db.agentReport.findUniqueOrThrow({ where: { runId: l1.runId } })).items as { label: string }[];
  assert.ok(!items.some((i) => i.label === "recommendation"));
  await db.agent.update({ where: { key: "atlas" }, data: { authorityLevel: 2, instructions: "Version 4" } });
  const down = await real("atlas", fake("throw"));
  assert.equal(down.status, "error");
  assert.match(down.reason!, /pretend outage/);
});

test("memory: edit, delete, restore and revert keep every version; temporary ones expire", { skip }, async () => {
  const m = await memory.addMemory("apex", { text: "Ben is new.", kind: "permanent", expiresAt: null }, null);
  memoryIds.push(m.id);
  await memory.editMemory(m.id, { text: "Ben is new until January.", kind: "permanent", expiresAt: null }, null);
  await memory.setMemoryActive(m.id, false, null);
  assert.ok(!(await runner.activeMemories("apex")).some((x) => x.id === m.id));
  await memory.setMemoryActive(m.id, true, null);
  const first = await db.agentMemoryVersion.findFirstOrThrow({ where: { memoryId: m.id, action: "create" } });
  await memory.revertMemory(m.id, first.id, null);
  const versions = await db.agentMemoryVersion.findMany({ where: { memoryId: m.id }, orderBy: { at: "asc" } });
  assert.deepEqual(versions.map((v) => v.action), ["create", "edit", "delete", "restore", "edit"]);
  assert.equal((await db.agentMemory.findUnique({ where: { id: m.id } }))?.text, "Ben is new.");
  const t = await memory.addMemory("apex", { text: "Short week.", kind: "temporary", expiresAt: new Date(Date.now() - 1000) }, null);
  memoryIds.push(t.id);
  assert.ok(!(await runner.activeMemories("apex")).some((x) => x.id === t.id), "expired memories aren't followed");
  assert.ok("error" in memory.cleanMemory({ text: "Short week", kind: "temporary", expires: "2020-01-01" }));
});

test("feedback: 👎 with a note; 'make this a rule' creates a memory only when the Owner ticks it", { skip }, async () => {
  const rep = await db.agentReport.findFirstOrThrow({ where: { runId: { in: runIds }, agentKey: "apex", passed: true }, orderBy: { createdAt: "desc" } });
  const fb = await memory.giveFeedback({ reportId: rep.id, itemIndex: 0, verdict: "down", note: "Not a concern this month." }, null);
  assert.equal(fb.memoryId, null);
  const fb2 = await memory.giveFeedback({ reportId: rep.id, itemIndex: 0, verdict: "down", note: "Not a concern this month.",
    rule: { text: "Don't flag December close rates for new reps.", kind: "permanent", expiresAt: null } }, null);
  assert.ok(fb2.memoryId);
  memoryIds.push(fb2.memoryId!);
  assert.equal(await db.agentFeedback.count({ where: { reportId: rep.id } }), 1, "saving again replaces it");
  assert.equal((await db.agentMemory.findUnique({ where: { id: fb2.memoryId! } }))?.source, "feedback");
});

test("nothing was sent to anyone except the Owner's spending alerts", { skip }, async () => {
  assert.equal(await db.chatMessage.count(), counts.chat, "no team messages");
  assert.equal(await db.textMessage.count(), counts.texts, "no texts");
  assert.equal(await db.customerMessage.count(), counts.customer, "no customer emails or texts");
  assert.equal(await db.notification.count({ where: { kind: { not: "agent" }, createdAt: { gte: new Date(Date.now() - 3600_000) } } }), 0, "no other notifications");
  const pushes = await db.pushLog.findMany({ where: { createdAt: { gte: new Date(Date.now() - 3600_000) } }, select: { kind: true } }).catch(() => []);
  assert.ok(pushes.every((p) => p.kind === "agent"), "only spending-alert pushes");
});
