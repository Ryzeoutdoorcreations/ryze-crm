import Link from "next/link";
import { notFound } from "next/navigation";
import { db } from "@/lib/db";
import { getSetting } from "@/lib/settings";
import { requireCommandCenter } from "@/lib/command-center/access";
import { AZ } from "@/lib/command-center/core";
import { agentDefault, AGENTS_CAN_ENABLE, fmtFact, MODELS, PRICES, worstCaseMicros, type Fact, type ReportItem } from "@/lib/agents/core";
import { agentSpend, ensureAgents } from "@/lib/agents/runner";
import { previewAction, saveAgentAction } from "../actions";
import { RunLog } from "../run-log";

export const dynamic = "force-dynamic";
const money = (micros: number) => `$${(micros / 1_000_000).toFixed(micros > 0 && micros < 10_000 ? 3 : 2)}`;
const when = (d: Date) => d.toLocaleString("en-US", { timeZone: AZ, weekday: "short", month: "short", day: "numeric", hour: "numeric", minute: "2-digit" });
const LABEL: Record<ReportItem["label"], { text: string; cls: string }> = {
  verified: { text: "Verified", cls: "bg-emerald-100 text-emerald-800" },
  recommendation: { text: "AI recommendation", cls: "bg-violet-100 text-violet-800" },
  missing: { text: "Missing data", cls: "bg-amber-100 text-amber-900" },
};

/** One agent: its latest report, settings (on/off locked, schedule off), free mock preview and its run log. Owner only. */
export default async function AgentPage({ params, searchParams }: { params: Promise<{ key: string }>; searchParams: Promise<{ saved?: string; run?: string }> }) {
  await requireCommandCenter();
  const { key } = await params;
  const sp = await searchParams;
  const def = agentDefault(key);
  if (!def) notFound();
  await ensureAgents();
  const [agent, runs, report, spend, stopped] = await Promise.all([
    db.agent.findUnique({ where: { key } }),
    db.agentRun.findMany({ where: { agentKey: key }, orderBy: { startedAt: "desc" }, take: 20 }),
    db.agentReport.findFirst({ where: { agentKey: key }, orderBy: { createdAt: "desc" } }),
    agentSpend(),
    getSetting("agents.stopAll"),
  ]);
  if (!agent) notFound();
  const justRan = sp.run ? runs.find((r) => r.id === sp.run) : null;
  const facts = (report?.facts ?? []) as Fact[];
  const byKey = new Map(facts.map((f) => [f.key, f]));
  const items = (report?.items ?? []) as ReportItem[];
  const reportRun = report ? runs.find((r) => r.id === report.runId) : null;
  const worst = PRICES[agent.model] ? worstCaseMicros(agent.model, agent.maxInputTokens, agent.maxOutputTokens) : null;

  return (
    <div className="mx-auto min-w-0 max-w-5xl space-y-4">
      <Link href="/command-center/agents" className="text-sm text-violet-700">‹ AI agents</Link>
      <header className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <h1 className="text-2xl font-bold text-slate-900">{def.name} <span className="font-normal text-slate-600">· {def.title}</span></h1>
          <p className="text-sm text-slate-600">{def.brief}</p>
        </div>
        <form action={previewAction} className="shrink-0">
          <input type="hidden" name="key" value={key} />
          <button className="rounded-lg bg-violet-700 px-4 py-2 text-sm font-medium text-white">Run free mock preview</button>
          <p className="mt-1 max-w-[16rem] text-xs text-slate-500">Uses today&apos;s real numbers. The wording is fixed code, not AI. Costs nothing, sends nothing.</p>
        </form>
      </header>
      {Number(stopped) === 1 && <p className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-800">Stop all agents is on: runs and previews are refused.</p>}
      {sp.saved && <p className="rounded-lg bg-emerald-50 px-3 py-2 text-sm text-emerald-800">Saved.</p>}
      {justRan && justRan.status !== "ok" && <p className="rounded-lg bg-amber-50 px-3 py-2 text-sm text-amber-900">Run {justRan.status}: {justRan.reason}</p>}

      <section className="rounded-xl border border-slate-200 bg-white p-4">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h2 className="font-semibold text-slate-900">Latest report</h2>
          {report && <p className="text-xs text-slate-500">{when(report.createdAt)} · facts for {report.day}{reportRun?.mocked ? " · mock preview, no AI" : ""}</p>}
        </div>
        {!report ? <p className="mt-2 text-sm text-slate-600">No report yet. Tap Run free mock preview to see the format with today&apos;s numbers.</p> : (
          <>
            {!report.passed && <div className="mt-2 rounded-lg bg-red-50 px-3 py-2 text-sm text-red-800">Rejected by the number check, don&apos;t rely on it:<ul className="list-disc pl-5">{report.problems.map((p) => <li key={p}>{p}</li>)}</ul></div>}
            <p className="mt-2 font-medium text-slate-900">{report.headline}</p>
            <ul className="mt-2 space-y-2">
              {items.map((it, i) => (
                <li key={i} className="rounded-lg border border-slate-100 p-3">
                  <span className={`rounded-full px-2 py-0.5 text-xs font-medium ${LABEL[it.label].cls}`}>{LABEL[it.label].text}</span>
                  <p className="mt-1 text-sm text-slate-800">{it.text}</p>
                  {it.facts.length > 0 && (
                    <p className="mt-1 text-xs text-slate-500">From: {it.facts.map((k) => { const f = byKey.get(k); if (!f) return <span key={k}>{k} </span>;
                      return f.link ? <Link key={k} href={f.link} className="mr-2 text-violet-700 underline">{f.label}</Link> : <span key={k} className="mr-2">{f.label} = {fmtFact(f)}</span>; })}</p>
                  )}
                </li>
              ))}
            </ul>
            <details className="mt-3 text-sm">
              <summary className="cursor-pointer text-slate-600">All {facts.length} verified facts the agent was given</summary>
              <ul className="mt-2 space-y-1 text-slate-700">{facts.map((f) => <li key={f.key}><span className="text-slate-500">{f.label}:</span> {f.link ? <Link href={f.link} className="text-violet-700 underline">{fmtFact(f)}</Link> : fmtFact(f)}</li>)}</ul>
            </details>
          </>
        )}
      </section>

      <form action={saveAgentAction} className="space-y-3 rounded-xl border border-slate-200 bg-white p-4">
        <input type="hidden" name="key" value={key} />
        <h2 className="font-semibold text-slate-900">Settings</h2>
        <label className="flex items-center gap-2 text-sm text-slate-800">
          <input type="checkbox" name="enabled" defaultChecked={agent.enabled} disabled={!AGENTS_CAN_ENABLE} /> On (real AI reports)
        </label>
        {!AGENTS_CAN_ENABLE && <p className="-mt-2 text-xs text-slate-500">Locked off in this build. Turning an agent on comes after your go-ahead.</p>}
        <p className="text-sm text-slate-800">Schedule: <span className="font-medium">Off</span> <span className="text-xs text-slate-500">(no automatic runs yet)</span></p>
        <label className="block text-sm text-slate-800">Model
          <select name="model" defaultValue={agent.model} className="mt-1 block rounded-md border border-slate-300 px-3 py-2">
            {MODELS.map((m) => <option key={m} value={m}>{m} (${PRICES[m].in} / ${PRICES[m].out} per million tokens)</option>)}
          </select>
        </label>
        <div className="grid gap-3 sm:grid-cols-3">
          <label className="block text-sm text-slate-800">Monthly budget ($)
            <input name="budget" inputMode="decimal" defaultValue={agent.monthlyBudgetUsd || ""} placeholder="0" className="mt-1 block w-full rounded-md border border-slate-300 px-3 py-2" />
          </label>
          <label className="block text-sm text-slate-800">Max output tokens per run
            <input name="maxOut" inputMode="numeric" defaultValue={agent.maxOutputTokens} className="mt-1 block w-full rounded-md border border-slate-300 px-3 py-2" />
          </label>
          <label className="block text-sm text-slate-800">Max input tokens per run
            <input name="maxIn" inputMode="numeric" defaultValue={agent.maxInputTokens} className="mt-1 block w-full rounded-md border border-slate-300 px-3 py-2" />
          </label>
        </div>
        <p className="text-xs text-slate-500">Spent this month {money(spend.byAgent[key] ?? 0)}.{worst != null ? ` One run can cost at most ${money(worst)} with these caps; a run is refused if that would pass the budget.` : ""} $0 = no real AI calls.</p>
        <label className="block text-sm text-slate-800">Extra instructions (optional)
          <textarea name="instructions" defaultValue={agent.instructions} rows={3} maxLength={2000} className="mt-1 block w-full rounded-md border border-slate-300 px-3 py-2" placeholder="For example: focus on Tucson jobs" />
        </label>
        <button className="rounded-lg bg-violet-700 px-4 py-2 text-sm font-medium text-white">Save settings</button>
      </form>

      <RunLog runs={runs} timeZone={AZ} />
    </div>
  );
}
