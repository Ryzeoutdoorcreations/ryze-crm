import "server-only";
/**
 * The agent runner (AI Command Center, David 2026-12-18/19). A run has two halves so the slow AI call can happen in a
 * background worker (netlify/functions/agents-run-background.mts, up to 15 minutes) instead of a page request:
 *
 *   prepareRun: Stop all → refused. Agent off → refused. Read the verified facts (./data.ts); too big → refused.
 *     Real runs: same facts as the last good report → skipped (nothing sent, nothing spent). Worst-case cost checked
 *     against the $50 hard cap for all agents (and the agent's own limit if one is set), counting runs still in
 *     progress → refused if over. Otherwise a "running" row is saved holding that worst case against the budget and
 *     the request for the worker.
 *   finishRun: price the real usage, release the hold, parse the JSON report, run the number check (a number RyzeOS
 *     didn't give it → rejected), save the report, and send the Owner a spending alert at 50, 75, 90 and 100%.
 *
 * runAgent does both in-process (mock previews, tests, local development).
 * Nothing here changes a business record or messages anyone except the Owner's spending alerts.
 */
import { Prisma } from "@prisma/client";
import { db } from "../db";
import { audit } from "../audit";
import { getSetting } from "../settings";
import { notify } from "../notifications";
import { agentsStopped } from "../command-center/access";
import {
  AGENT_DEFAULTS, AGENTS_CAN_ENABLE, agentDefault, budgetCheck, checkReport, effectiveLevel, estimateTokens, factsHash, factsMessage, newThresholds,
  parseReport, PRICES, systemPrompt, usageMicros, worstCaseMicros, type AgentKey, type Fact, type Usage,
} from "./core";
import { agentInput } from "./data";
import { mockProvider, providerFor, type Provider } from "./providers";

/** A run still "running" after this long is treated as failed and stops holding budget. */
const STALE_MS = 20 * 60_000;

/** The first moment of this month in Arizona (UTC-7 all year). */
export function monthStartAz(now = new Date()) {
  const az = new Date(now.getTime() - 7 * 3600_000);
  return new Date(Date.UTC(az.getUTCFullYear(), az.getUTCMonth(), 1, 7));
}

/** Make sure APEX and ATLAS have a settings row. Existing rows are never changed. */
export async function ensureAgents() {
  for (const a of AGENT_DEFAULTS) {
    await db.agent.upsert({ where: { key: a.key }, update: {}, create: { key: a.key, name: a.name, title: a.title, department: a.department, model: a.model,
      maxOutputTokens: a.maxOutputTokens, maxInputTokens: a.maxInputTokens } });
  }
}

/** Mark runs stuck in "running" as failed so they stop holding budget. */
async function expireStale(now: Date) {
  await db.agentRun.updateMany({ where: { status: "running", startedAt: { lt: new Date(now.getTime() - STALE_MS) } },
    data: { status: "error", reason: "The background run never finished.", reservedMicros: 0, request: Prisma.DbNull, finishedAt: now } });
}

/** This month's spending per agent and in total: what runs cost plus what runs in progress are holding. */
export async function agentSpend(now = new Date()) {
  const rows = await db.agentRun.groupBy({ by: ["agentKey"], where: { startedAt: { gte: monthStartAz(now) } }, _sum: { costMicros: true, reservedMicros: true } });
  const byAgent = Object.fromEntries(rows.map((r) => [r.agentKey, (r._sum.costMicros ?? 0) + (r._sum.reservedMicros ?? 0)]));
  return { byAgent, total: Object.values(byAgent).reduce((a, b) => a + b, 0) };
}

export async function activeMemories(key: string, now = new Date()) {
  return db.agentMemory.findMany({ where: { agentKey: key, active: true, OR: [{ expiresAt: null }, { expiresAt: { gt: now } }] }, orderBy: { createdAt: "asc" },
    select: { id: true, text: true, kind: true, expiresAt: true } });
}

export type Trigger = "manual" | "preview" | "schedule";
export type RunOptions = {
  trigger: Trigger;
  userId: string | null;
  now?: Date;
  /** Tests only: a stand-in for the real provider. */
  provider?: Provider;
};
export type RunStatus = "ok" | "skipped" | "refused" | "rejected" | "error" | "running";
export type RunResult = { runId: string; status: RunStatus; reason: string | null; reportId: string | null };
export type AiRequest = { model: string; maxOutputTokens: number; system: string; user: string };
type Stored = AiRequest & { facts: Fact[]; day: string; ownerTexts: string[]; level: number };
export type Prepared = { done: RunResult } | { runId: string; request: AiRequest; mocked: boolean; providerId: string };

async function record(key: string, base: Record<string, unknown>, status: RunStatus, reason: string | null, userId: string | null, extra: Record<string, unknown> = {}) {
  const run = await db.agentRun.create({ data: { agentKey: key, ...base, status, reason, finishedAt: new Date(), ...extra } as never });
  await audit(userId, "agent", key, `run_${status}`, { runId: run.id, trigger: base.trigger, ...(reason ? { reason } : {}) });
  return { runId: run.id, status, reason, reportId: null };
}

export async function prepareRun(key: AgentKey, opts: RunOptions): Promise<Prepared> {
  const now = opts.now ?? new Date();
  const def = agentDefault(key);
  if (!def) throw new Error(`Unknown agent ${key}`);
  await ensureAgents();
  await expireStale(now);
  const agent = (await db.agent.findUnique({ where: { key } }))!;
  const preview = opts.trigger === "preview";
  const provider = preview ? mockProvider : opts.provider ?? providerFor(agent.provider);
  const base = { trigger: opts.trigger, provider: provider.id, model: provider.mocked ? "mock" : agent.model, mocked: provider.mocked, startedById: opts.userId, startedAt: now };
  const done = async (status: RunStatus, reason: string, extra: Record<string, unknown> = {}) => ({ done: await record(key, base, status, reason, opts.userId, extra) });

  if (await agentsStopped()) return done("refused", "Stop all agents is on.");
  if (!preview && !(agent.enabled && AGENTS_CAN_ENABLE)) return done("refused", `${def.name} is off.`);

  const [input, memories, feedback] = await Promise.all([
    agentInput(key, opts.userId, now),
    activeMemories(key, now),
    db.agentFeedback.findMany({ where: { agentKey: key, memoryId: null }, orderBy: { createdAt: "desc" }, take: 20, select: { verdict: true, itemText: true, note: true } }),
  ]);
  const level = effectiveLevel(agent.authorityLevel);
  const system = systemPrompt(def, agent.instructions, level, memories, feedback), user = factsMessage(input.day, input.facts);
  // The hash covers the facts AND the agent's instructions/memories, so teaching it something makes the next run go.
  const inputHash = factsHash([...input.facts, { key: "~prompt", label: "prompt", value: system, unit: "text" }]);
  const est = estimateTokens(system + user);
  const ids = { inputHash, snapshotId: input.snapshotId };
  if (est > agent.maxInputTokens) return done("refused", `The facts are about ${est} tokens, over this agent's input cap of ${agent.maxInputTokens}.`, ids);

  let reservedMicros = 0;
  if (!provider.mocked) {
    if (!PRICES[agent.model]) return done("refused", `No price on file for ${agent.model}, so its cost can't be checked.`, ids);
    const last = await db.agentRun.findFirst({ where: { agentKey: key, status: { in: ["ok", "running"] }, mocked: false }, orderBy: { startedAt: "desc" }, select: { inputHash: true, status: true } });
    if (last?.inputHash === inputHash) return done("skipped", last.status === "running" ? "A run with the same facts is already in progress." : "Nothing changed since the last report (same facts, same instructions).", ids);
    reservedMicros = worstCaseMicros(agent.model, est, agent.maxOutputTokens);
    const spend = await agentSpend(now);
    const verdict = budgetCheck({ agentBudgetUsd: agent.monthlyBudgetUsd, agentSpentMicros: spend.byAgent[key] ?? 0,
      companyBudgetUsd: Number(await getSetting("agents.monthlyBudget")) || 0, companySpentMicros: spend.total }, reservedMicros);
    if (!verdict.ok) return done("refused", verdict.reason, ids);
  }
  const request: AiRequest = { model: agent.model, maxOutputTokens: agent.maxOutputTokens, system, user };
  const stored: Stored = { ...request, facts: input.facts, day: input.day, ownerTexts: [agent.instructions, ...memories.map((m) => m.text)], level };
  const run = await db.agentRun.create({ data: { agentKey: key, ...base, status: "running", reservedMicros, request: stored as object, ...ids } });
  return { runId: run.id, request, mocked: provider.mocked, providerId: provider.id };
}

export type Reply = { text: string; usage: Usage; model: string } | { error: string };

export async function finishRun(runId: string, reply: Reply, now = new Date()): Promise<RunResult> {
  const run = await db.agentRun.findUnique({ where: { id: runId } });
  if (!run || run.status !== "running" || !run.request) return { runId, status: (run?.status as RunStatus) ?? "error", reason: run?.reason ?? "Run not found.", reportId: null };
  const req = run.request as unknown as Stored;
  const close = async (status: RunStatus, reason: string | null, extra: Record<string, unknown> = {}, report?: { headline: string; items: unknown; passed: boolean; problems: string[] }) => {
    // Only the run that is still "running" may close it (a second finish for the same run does nothing).
    const claimed = await db.agentRun.updateMany({ where: { id: runId, status: "running" }, data: { status, reason, reservedMicros: 0, request: Prisma.DbNull, finishedAt: now,
      ms: now.getTime() - run.startedAt.getTime(), ...extra } });
    if (!claimed.count) return { runId, status: "error" as RunStatus, reason: "Already finished.", reportId: null };
    let reportId: string | null = null;
    if (report) reportId = (await db.agentReport.create({ data: { runId, agentKey: run.agentKey, day: req.day, headline: report.headline, items: report.items as object, facts: req.facts as object, passed: report.passed, problems: report.problems } })).id;
    await audit(run.startedById, "agent", run.agentKey, `run_${status}`, { runId, trigger: run.trigger, mocked: run.mocked, ...(reason ? { reason } : {}) });
    if (!run.mocked) await spendingAlerts(now).catch((e) => console.error("agent spending alert", e));
    return { runId, status, reason, reportId };
  };
  if ("error" in reply) return close("error", reply.error.slice(0, 300));
  const model = run.mocked ? "mock" : reply.model;
  const usage = { inputTokens: reply.usage.input, outputTokens: reply.usage.output, cacheRead: reply.usage.cacheRead, cacheWrite: reply.usage.cacheWrite,
    costMicros: run.mocked ? 0 : usageMicros(PRICES[reply.model] ? reply.model : req.model, reply.usage), model };
  let draft;
  try { draft = parseReport(reply.text); } catch (e) {
    return close("rejected", `The reply wasn't a valid report: ${e instanceof Error ? e.message : "unreadable"}`, usage);
  }
  if (req.level < 2) draft.items = draft.items.filter((i) => i.label !== "recommendation");
  const problems = checkReport(draft, req.facts, req.ownerTexts);
  const report = { headline: draft.headline, items: draft.items, passed: !problems.length, problems };
  if (problems.length) return close("rejected", `Failed the number check: ${problems[0]}${problems.length > 1 ? ` (+${problems.length - 1} more)` : ""}`, usage, report);
  return close("ok", null, usage, report);
}

/** Prepare, call the provider and finish in one go: mock previews, tests and local development. */
export async function runAgent(key: AgentKey, opts: RunOptions): Promise<RunResult> {
  const p = await prepareRun(key, opts);
  if ("done" in p) return p.done;
  const def = agentDefault(key)!;
  const provider = opts.trigger === "preview" ? mockProvider : opts.provider ?? providerFor(p.providerId);
  const run = await db.agentRun.findUnique({ where: { id: p.runId }, select: { request: true } });
  const facts = ((run?.request ?? {}) as unknown as Stored).facts ?? [];
  let reply: Reply;
  try {
    reply = await provider.complete({ def, model: p.request.model, system: p.request.system, user: p.request.user, facts, maxOutputTokens: p.request.maxOutputTokens });
  } catch (e) {
    reply = { error: e instanceof Error ? e.message : "The AI call failed." };
  }
  return finishRun(p.runId, reply);
}

/**
 * Tell the Owner(s) when all agents together pass 50, 75 and 90% of the monthly limit, and when it's used up (runs
 * then stop until the 1st). Each level is sent once a month; what was sent is kept in the setting agents.alertsSent.
 */
export async function spendingAlerts(now = new Date()) {
  const limit = Number(await getSetting("agents.monthlyBudget")) || 0;
  if (limit <= 0) return [];
  const month = monthStartAz(now).toISOString().slice(0, 7);
  const spend = await agentSpend(now);
  const used = Math.floor((spend.total / (limit * 1_000_000)) * 100);
  const row = await db.setting.findUnique({ where: { key: "agents.alertsSent" } });
  const saved = (row?.value ?? {}) as { month?: string; sent?: number[] };
  const already = saved.month === month ? saved.sent ?? [] : [];
  const fresh = newThresholds(used, already);
  if (!fresh.length) return [];
  await db.setting.upsert({ where: { key: "agents.alertsSent" }, update: { value: { month, sent: [...already, ...fresh] } }, create: { key: "agents.alertsSent", value: { month, sent: fresh } } });
  const owners = (await db.user.findMany({ where: { active: true, deletedAt: null, role: { key: "owner" } }, select: { id: true } })).map((u) => u.id);
  const top = Math.max(...fresh);
  const dollars = `$${(spend.total / 1_000_000).toFixed(2)} of $${limit.toFixed(2)}`;
  await notify(owners, "agent", {
    title: top >= 100 ? "AI agents paused: monthly limit reached" : `AI agents used ${top}% of this month's limit`,
    body: top >= 100 ? `${dollars} spent. Agent runs are paused until the 1st unless you raise the limit.` : `${dollars} spent so far this month.`,
    url: "/command-center/agents",
  });
  return fresh;
}
