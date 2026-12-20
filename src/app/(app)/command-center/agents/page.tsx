import Link from "next/link";
import { db } from "@/lib/db";
import { getSetting } from "@/lib/settings";
import { requireCommandCenter } from "@/lib/command-center/access";
import { AZ } from "@/lib/command-center/core";
import { budgetUsedPct } from "@/lib/agents/core";
import { agentSpend, ensureAgents } from "@/lib/agents/runner";
import { saveCompanyBudgetAction } from "./actions";
import { RunLog } from "./run-log";

export const dynamic = "force-dynamic";
const money = (micros: number) => `$${(micros / 1_000_000).toFixed(2)}`;

/** AI agents: their switch and budget, the company-wide agent budget and the full run log. Owner only. */
export default async function AgentsPage({ searchParams }: { searchParams: Promise<{ saved?: string }> }) {
  await requireCommandCenter();
  const sp = await searchParams;
  await ensureAgents();
  const [agents, runs, spend, companyBudget, stopped] = await Promise.all([
    db.agent.findMany({ orderBy: { createdAt: "asc" } }),
    db.agentRun.findMany({ orderBy: { startedAt: "desc" }, take: 50 }),
    agentSpend(),
    getSetting("agents.monthlyBudget"),
    getSetting("agents.stopAll"),
  ]);
  const company = Number(companyBudget) || 0;

  return (
    <div className="mx-auto min-w-0 max-w-5xl space-y-4">
      <Link href="/command-center" className="text-sm text-violet-700">‹ AI Command Center</Link>
      <div>
        <h1 className="text-2xl font-bold text-slate-900">AI agents</h1>
        <p className="text-sm text-slate-600">Agents write reports for you from RyzeOS&apos;s verified numbers, with Claude. They can recommend but can&apos;t change records or message anyone (authority level 2). Daily reports run at 6:00 AM Arizona.</p>
      </div>
      {Number(stopped) === 1 && <p className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-800">Stop all agents is on: every run, previews included, is refused.</p>}
      {sp.saved && <p className="rounded-lg bg-emerald-50 px-3 py-2 text-sm text-emerald-800">Saved.</p>}

      <div className="grid gap-3 sm:grid-cols-2">
        {agents.map((a) => {
          const spent = spend.byAgent[a.key] ?? 0, used = budgetUsedPct(spent, a.monthlyBudgetUsd);
          return (
            <Link key={a.key} href={`/command-center/agents/${a.key}`} className="rounded-xl border border-slate-200 bg-white p-4 hover:border-violet-300">
              <div className="flex items-baseline justify-between gap-2">
                <p className="font-semibold text-slate-900">{a.name} <span className="font-normal text-slate-600">· {a.title}</span></p>
                <span className={`rounded-full px-2 py-0.5 text-xs font-medium ${a.enabled ? "bg-emerald-100 text-emerald-800" : "bg-slate-100 text-slate-700"}`}>{a.enabled ? "On" : "Off"}</span>
              </div>
              <p className="mt-1 text-sm text-slate-600">{a.model} · {a.schedule === "daily_6am" ? "daily 6 AM" : "manual only"} · level {a.authorityLevel}</p>
              <p className="mt-1 text-sm text-slate-600">Spent this month {money(spent)}{a.monthlyBudgetUsd > 0 ? ` of its own $${a.monthlyBudgetUsd.toFixed(2)}` : ""}{used != null && used >= 75 ? <span className="ml-1 font-semibold text-amber-800">({used}%)</span> : null}</p>
            </Link>
          );
        })}
      </div>

      <form action={saveCompanyBudgetAction} className="rounded-xl border border-slate-200 bg-white p-4">
        <label className="block text-sm font-medium text-slate-800">Monthly limit for all agents together ($)
          <input name="budget" inputMode="decimal" defaultValue={company || ""} placeholder="0" className="mt-1 block w-40 rounded-md border border-slate-300 px-3 py-2" />
        </label>
        <p className="mt-1 text-xs text-slate-500">Spent this month: {money(spend.total)}{company > 0 ? ` (${Math.floor((spend.total / (company * 1_000_000)) * 100)}%)` : ""}. A hard cap: runs stop when it is reached, until the 1st. You get an alert at 50%, 75% and 90%. Onyx has its own limit in Settings › AI assistant.</p>
        <button className="mt-2 rounded-lg bg-violet-700 px-4 py-2 text-sm font-medium text-white">Save limit</button>
      </form>

      <RunLog runs={runs} showAgent timeZone={AZ} />
    </div>
  );
}
