import "server-only";
/**
 * The agent runner (AI Command Center phase 2, David 2026-12-18). One run, in order:
 *   1. Stop all agents on → refused (previews too).
 *   2. A real run needs the agent switched on; this build can't switch one on, so only free mock previews run.
 *   3. Read the verified facts (./data.ts). Too big for the agent's input cap → refused.
 *   4. Real runs only: the same facts as the last good run → skipped, nothing sent, nothing spent.
 *   5. Real runs only: worst-case cost checked against the agent's and the company's monthly agent budgets → refused if over.
 *   6. Call the provider (mock or Claude), then parse the JSON report and run the number check. A report that uses a
 *      number RyzeOS didn't give it is saved as rejected and never shown as a normal report.
 *   7. Every attempt, refusals included, is written to the run log (AgentRun) and the audit log.
 * Nothing here changes a business record or sends a message.
 */
import { db } from "../db";
import { audit } from "../audit";
import { getSetting } from "../settings";
import { agentsStopped } from "../command-center/access";
import {
  AGENT_DEFAULTS, AGENTS_CAN_ENABLE, agentDefault, budgetCheck, checkReport, estimateTokens, factsHash, factsMessage, parseReport, PRICES,
  systemPrompt, usageMicros, worstCaseMicros, type AgentKey,
} from "./core";
import { agentInput } from "./data";
import { mockProvider, providerFor, type Provider } from "./providers";

/** The first moment of this month in Arizona (UTC-7 all year). */
export function monthStartAz(now = new Date()) {
  const az = new Date(now.getTime() - 7 * 3600_000);
  return new Date(Date.UTC(az.getUTCFullYear(), az.getUTCMonth(), 1, 7));
}

/** Make sure APEX and ATLAS have a settings row (created OFF, $0 budget). Existing rows are never changed. */
export async function ensureAgents() {
  for (const a of AGENT_DEFAULTS) {
    await db.agent.upsert({ where: { key: a.key }, update: {}, create: { key: a.key, name: a.name, title: a.title, department: a.department, model: a.model,
      maxOutputTokens: a.maxOutputTokens, maxInputTokens: a.maxInputTokens } });
  }
}

export async function agentSpend(now = new Date()) {
  const rows = await db.agentRun.groupBy({ by: ["agentKey"], where: { startedAt: { gte: monthStartAz(now) } }, _sum: { costMicros: true } });
  const byAgent = Object.fromEntries(rows.map((r) => [r.agentKey, r._sum.costMicros ?? 0]));
  return { byAgent, total: rows.reduce((a, r) => a + (r._sum.costMicros ?? 0), 0) };
}

export type RunOptions = {
  trigger: "manual" | "preview";
  userId: string | null;
  now?: Date;
  /** Tests only: a stand-in for the real provider. */
  provider?: Provider;
  /** Tests only: pretend this build may switch agents on. */
  canEnable?: boolean;
};
export type RunResult = { runId: string; status: "ok" | "skipped" | "refused" | "rejected" | "error"; reason: string | null; reportId: string | null };

export async function runAgent(key: AgentKey, opts: RunOptions): Promise<RunResult> {
  const now = opts.now ?? new Date();
  const def = agentDefault(key);
  if (!def) throw new Error(`Unknown agent ${key}`);
  await ensureAgents();
  const agent = (await db.agent.findUnique({ where: { key } }))!;
  const preview = opts.trigger === "preview";
  const provider = preview ? mockProvider : opts.provider ?? providerFor(agent.provider);
  const t0 = Date.now();
  const base = { agentKey: key, trigger: opts.trigger, provider: provider.id, model: provider.mocked ? "mock" : agent.model, mocked: provider.mocked, startedById: opts.userId, startedAt: now };

  const finish = async (status: RunResult["status"], reason: string | null, extra: Record<string, unknown> = {}, report?: { headline: string; items: unknown; facts: unknown; day: string; passed: boolean; problems: string[] }) => {
    const run = await db.agentRun.create({ data: { ...base, status, reason, ms: Date.now() - t0, finishedAt: new Date(), ...extra } });
    let reportId: string | null = null;
    if (report) reportId = (await db.agentReport.create({ data: { runId: run.id, agentKey: key, ...report, items: report.items as object, facts: report.facts as object } })).id;
    await audit(opts.userId, "agent", key, `run_${status}`, { runId: run.id, trigger: opts.trigger, mocked: provider.mocked, ...(reason ? { reason } : {}) });
    return { runId: run.id, status, reason, reportId };
  };

  if (await agentsStopped()) return finish("refused", "Stop all agents is on.");
  if (!preview && !(agent.enabled && (opts.canEnable ?? AGENTS_CAN_ENABLE))) return finish("refused", `${def.name} is off. Only free mock previews can run in this build.`);

  const input = await agentInput(key, opts.userId, now);
  const system = systemPrompt(def, agent.instructions), user = factsMessage(input.day, input.facts);
  const inputHash = factsHash(input.facts);
  const est = estimateTokens(system + user);
  const ids = { inputHash, snapshotId: input.snapshotId };
  if (est > agent.maxInputTokens) return finish("refused", `The facts are about ${est} tokens, over this agent's input cap of ${agent.maxInputTokens}.`, ids);

  const model = provider.mocked ? "mock" : agent.model;
  if (!provider.mocked) {
    if (!PRICES[agent.model]) return finish("refused", `No price on file for ${agent.model}, so its cost can't be checked.`, ids);
    const last = await db.agentRun.findFirst({ where: { agentKey: key, status: "ok", mocked: false }, orderBy: { startedAt: "desc" }, select: { inputHash: true } });
    if (last?.inputHash === inputHash) return finish("skipped", "The verified facts haven't changed since the last report.", ids);
    const spend = await agentSpend(now);
    const verdict = budgetCheck({ agentBudgetUsd: agent.monthlyBudgetUsd, agentSpentMicros: spend.byAgent[key] ?? 0,
      companyBudgetUsd: Number(await getSetting("agents.monthlyBudget")) || 0, companySpentMicros: spend.total }, worstCaseMicros(agent.model, est, agent.maxOutputTokens));
    if (!verdict.ok) return finish("refused", verdict.reason, ids);
  }

  let reply;
  try {
    reply = await provider.complete({ def, model, system, user, facts: input.facts, maxOutputTokens: agent.maxOutputTokens });
  } catch (e) {
    return finish("error", e instanceof Error ? e.message.slice(0, 300) : "The AI call failed.", ids);
  }
  const usage = { inputTokens: reply.usage.input, outputTokens: reply.usage.output, cacheRead: reply.usage.cacheRead, cacheWrite: reply.usage.cacheWrite,
    costMicros: provider.mocked ? 0 : usageMicros(PRICES[reply.model] ? reply.model : agent.model, reply.usage), model: provider.mocked ? "mock" : reply.model };
  let draft;
  try {
    draft = parseReport(reply.text);
  } catch (e) {
    return finish("rejected", `The reply wasn't a valid report: ${e instanceof Error ? e.message : "unreadable"}`, { ...ids, ...usage });
  }
  const problems = checkReport(draft, input.facts);
  const report = { headline: draft.headline, items: draft.items, facts: input.facts, day: input.day, passed: !problems.length, problems };
  if (problems.length) return finish("rejected", `Failed the number check: ${problems[0]}${problems.length > 1 ? ` (+${problems.length - 1} more)` : ""}`, { ...ids, ...usage }, report);
  return finish("ok", null, { ...ids, ...usage }, report);
}
