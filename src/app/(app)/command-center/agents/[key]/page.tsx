import Link from "next/link";
import { notFound } from "next/navigation";
import { db } from "@/lib/db";
import { getSetting } from "@/lib/settings";
import { requireCommandCenter } from "@/lib/command-center/access";
import { AZ } from "@/lib/command-center/core";
import { agentDefault, AUTHORITY_LEVELS, budgetUsedPct, fmtFact, MODELS, PRICES, worstCaseMicros, type Fact, type ReportItem } from "@/lib/agents/core";
import { agentSpend, ensureAgents } from "@/lib/agents/runner";
import { addMemoryAction, editMemoryAction, feedbackAction, previewAction, runNowAction, saveAgentAction } from "../actions";
import { RunLog } from "../run-log";

export const dynamic = "force-dynamic";
const money = (micros: number) => `$${(micros / 1_000_000).toFixed(micros > 0 && micros < 10_000 ? 3 : 2)}`;
const when = (d: Date) => d.toLocaleString("en-US", { timeZone: AZ, weekday: "short", month: "short", day: "numeric", hour: "numeric", minute: "2-digit" });
const dayOf = (d: Date) => d.toLocaleDateString("en-CA", { timeZone: AZ });
const LABEL: Record<ReportItem["label"], { text: string; cls: string }> = {
  verified: { text: "Verified", cls: "bg-emerald-100 text-emerald-800" },
  recommendation: { text: "AI recommendation", cls: "bg-violet-100 text-violet-800" },
  missing: { text: "Missing data", cls: "bg-amber-100 text-amber-900" },
};
const input = "mt-1 block w-full rounded-md border border-slate-300 px-3 py-2";

function MemoryFields({ text = "", kind = "permanent", expires = "", prefix = "" }: { text?: string; kind?: string; expires?: string; prefix?: string }) {
  return (
    <>
      <textarea name={`${prefix}text`} defaultValue={text} rows={2} maxLength={500} className={input} placeholder="For example: Materials must be delivered 2 days before install." />
      <div className="mt-2 flex flex-wrap items-center gap-3 text-sm text-slate-700">
        <label className="flex items-center gap-1"><input type="radio" name={`${prefix}kind`} value="permanent" defaultChecked={kind !== "temporary"} /> Permanent</label>
        <label className="flex items-center gap-1"><input type="radio" name={`${prefix}kind`} value="temporary" defaultChecked={kind === "temporary"} /> Temporary until</label>
        <input type="date" name={`${prefix}expires`} defaultValue={expires} className="rounded-md border border-slate-300 px-2 py-1" />
      </div>
    </>
  );
}

/** One agent: latest report with 👍/👎 coaching, what it has been taught, settings and its run log. Owner only. */
export default async function AgentPage({ params, searchParams }: { params: Promise<{ key: string }>; searchParams: Promise<Record<string, string | undefined>> }) {
  await requireCommandCenter();
  const { key } = await params;
  const sp = await searchParams;
  const def = agentDefault(key);
  if (!def) notFound();
  await ensureAgents();
  const now = new Date();
  const [agent, runs, report, spend, stopped, companyBudget, memories] = await Promise.all([
    db.agent.findUnique({ where: { key } }),
    db.agentRun.findMany({ where: { agentKey: key }, orderBy: { startedAt: "desc" }, take: 20 }),
    db.agentReport.findFirst({ where: { agentKey: key }, orderBy: { createdAt: "desc" } }),
    agentSpend(),
    getSetting("agents.stopAll"),
    getSetting("agents.monthlyBudget"),
    db.agentMemory.findMany({ where: { agentKey: key }, orderBy: { createdAt: "desc" }, include: { versions: { orderBy: { at: "desc" } } } }),
  ]);
  if (!agent) notFound();
  const feedback = report ? await db.agentFeedback.findMany({ where: { reportId: report.id } }) : [];
  const fbByItem = new Map(feedback.map((f) => [f.itemIndex, f]));
  const justRan = sp.run ? runs.find((r) => r.id === sp.run) : null;
  const running = runs.some((r) => r.status === "running");
  const facts = (report?.facts ?? []) as Fact[];
  const byKey = new Map(facts.map((f) => [f.key, f]));
  const items = (report?.items ?? []) as ReportItem[];
  const reportRun = report ? runs.find((r) => r.id === report.runId) : null;
  const worst = PRICES[agent.model] ? worstCaseMicros(agent.model, agent.maxInputTokens, agent.maxOutputTokens) : null;
  const limit = Number(companyBudget) || 0;
  const usedPct = budgetUsedPct(spend.total, limit);
  const live = memories.filter((m) => m.active && (!m.expiresAt || m.expiresAt > now));
  const ended = memories.filter((m) => !m.active || (m.expiresAt && m.expiresAt <= now));

  return (
    <div className="mx-auto min-w-0 max-w-5xl space-y-4">
      {running && <meta httpEquiv="refresh" content="10" />}
      <Link href="/command-center/agents" className="text-sm text-violet-700">‹ AI agents</Link>
      <header className="space-y-2">
        <h1 className="text-2xl font-bold text-slate-900">{def.name} <span className="font-normal text-slate-600">· {def.title}</span></h1>
        <p className="text-sm text-slate-600">{def.brief}</p>
        <p className="text-sm text-slate-700">
          <span className={`rounded-full px-2 py-0.5 text-xs font-medium ${agent.enabled ? "bg-emerald-100 text-emerald-800" : "bg-slate-100 text-slate-700"}`}>{agent.enabled ? "On" : "Off"}</span>
          {" "}{agent.schedule === "daily_6am" ? "Daily report at 6:00 AM" : "Manual only"} · Level {agent.authorityLevel}: {AUTHORITY_LEVELS.find((l) => l.level === agent.authorityLevel)?.name} · {agent.model}
        </p>
        <p className="text-sm text-slate-700">All agents this month: {money(spend.total)} of ${limit.toFixed(2)}{usedPct != null ? ` (${usedPct}%)` : ""} · {def.name}: {money(spend.byAgent[key] ?? 0)}</p>
        <div className="flex flex-wrap gap-2">
          <form action={runNowAction}><input type="hidden" name="key" value={key} />
            <button disabled={running || !agent.enabled} className="rounded-lg bg-violet-700 px-4 py-2 text-sm font-medium text-white disabled:opacity-50">{running ? "Writing a report…" : "Run now with Claude"}</button></form>
          <form action={previewAction}><input type="hidden" name="key" value={key} />
            <button className="rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-slate-800">Free preview (no AI)</button></form>
        </div>
        <p className="text-xs text-slate-500">Run now uses today&apos;s numbers and counts against the monthly limit{worst != null ? ` (at most ${money(worst)} a run)` : ""}. If nothing changed since the last report, it&apos;s skipped for free.</p>
      </header>
      {Number(stopped) === 1 && <p className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-800">Stop all agents is on: runs and previews are refused.</p>}
      {sp.started && <p className="rounded-lg bg-violet-50 px-3 py-2 text-sm text-violet-900">Claude is writing the report. This page refreshes by itself; it usually takes under a minute.</p>}
      {sp.saved && <p className="rounded-lg bg-emerald-50 px-3 py-2 text-sm text-emerald-800">Settings saved.</p>}
      {justRan && justRan.status !== "ok" && <p className="rounded-lg bg-amber-50 px-3 py-2 text-sm text-amber-900">Run {justRan.status}: {justRan.reason}</p>}

      <section id="report" className="rounded-xl border border-slate-200 bg-white p-4">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h2 className="font-semibold text-slate-900">Latest report</h2>
          {report && <p className="text-xs text-slate-500">{when(report.createdAt)} · facts for {report.day} · {reportRun?.mocked ? "free preview, no AI" : reportRun?.model ?? "Claude"}{reportRun && !reportRun.mocked ? ` · ${money(reportRun.costMicros)}` : ""}</p>}
        </div>
        {sp.fbSaved && <p className="mt-2 rounded-lg bg-emerald-50 px-3 py-2 text-sm text-emerald-800">Feedback saved. The next report takes it into account.</p>}
        {sp.fbError && <p className="mt-2 rounded-lg bg-red-50 px-3 py-2 text-sm text-red-800">{sp.fbError}</p>}
        {!report ? <p className="mt-2 text-sm text-slate-600">No report yet. Tap Run now with Claude, or wait for the 6 AM report.</p> : (
          <>
            {!report.passed && <div className="mt-2 rounded-lg bg-red-50 px-3 py-2 text-sm text-red-800">Rejected by the number check, don&apos;t rely on it:<ul className="list-disc pl-5">{report.problems.map((p) => <li key={p}>{p}</li>)}</ul></div>}
            <p className="mt-2 font-medium text-slate-900">{report.headline}</p>
            <ul className="mt-2 space-y-2">
              {items.map((it, i) => {
                const fb = fbByItem.get(i);
                return (
                  <li key={i} className="rounded-lg border border-slate-100 p-3">
                    <div className="flex items-start justify-between gap-2">
                      <span className={`rounded-full px-2 py-0.5 text-xs font-medium ${LABEL[it.label].cls}`}>{LABEL[it.label].text}</span>
                      {fb && <span className="text-xs text-slate-500">{fb.verdict === "up" ? "👍" : "👎"} you{fb.memoryId ? " · made a rule" : ""}</span>}
                    </div>
                    <p className="mt-1 text-sm text-slate-800">{it.text}</p>
                    {it.facts.length > 0 && (
                      <p className="mt-1 text-xs text-slate-500">From: {it.facts.map((k) => { const f = byKey.get(k); if (!f) return <span key={k}>{k} </span>;
                        return f.link ? <Link key={k} href={f.link} className="mr-2 text-violet-700 underline">{f.label}</Link> : <span key={k} className="mr-2">{f.label} = {fmtFact(f)}</span>; })}</p>
                    )}
                    {fb?.note && <p className="mt-1 text-xs text-slate-600">Your note: {fb.note}</p>}
                    {reportRun && !reportRun.mocked && (
                      <details className="mt-2 text-sm">
                        <summary className="cursor-pointer text-violet-700">👍 / 👎 Coach {def.name} on this</summary>
                        <form action={feedbackAction} className="mt-2 space-y-2">
                          <input type="hidden" name="key" value={key} /><input type="hidden" name="reportId" value={report.id} /><input type="hidden" name="itemIndex" value={i} />
                          <div className="flex gap-4">
                            <label className="flex items-center gap-1"><input type="radio" name="verdict" value="up" defaultChecked={fb?.verdict === "up"} /> 👍 Helpful</label>
                            <label className="flex items-center gap-1"><input type="radio" name="verdict" value="down" defaultChecked={fb?.verdict !== "up"} /> 👎 Wrong or unhelpful</label>
                          </div>
                          <textarea name="note" defaultValue={fb?.note ?? ""} rows={2} maxLength={1000} className={input} placeholder="Why? For example: Ben is new, his close rate isn't a concern until January." />
                          <label className="flex items-center gap-2"><input type="checkbox" name="makeRule" /> Make this a rule {def.name} always follows</label>
                          <div className="rounded-md bg-slate-50 p-2"><p className="text-xs text-slate-500">Rule wording (leave blank to use your note):</p><MemoryFields prefix="rule" /></div>
                          <button className="rounded-lg bg-violet-700 px-3 py-1.5 text-sm font-medium text-white">Save feedback</button>
                        </form>
                      </details>
                    )}
                  </li>
                );
              })}
            </ul>
            <details className="mt-3 text-sm">
              <summary className="cursor-pointer text-slate-600">All {facts.length} verified facts the agent was given</summary>
              <ul className="mt-2 space-y-1 text-slate-700">{facts.map((f) => <li key={f.key}><span className="text-slate-500">{f.label}:</span> {f.link ? <Link href={f.link} className="text-violet-700 underline">{fmtFact(f)}</Link> : fmtFact(f)}</li>)}</ul>
            </details>
          </>
        )}
      </section>

      <section id="memory" className="space-y-3 rounded-xl border border-slate-200 bg-white p-4">
        <div>
          <h2 className="font-semibold text-slate-900">What {def.name} has been taught</h2>
          <p className="text-xs text-slate-500">Followed on every run. Only you can add or change these; {def.name} can&apos;t change its own rules or company policy. Every change is kept in the history.</p>
        </div>
        {sp.memSaved && <p className="rounded-lg bg-emerald-50 px-3 py-2 text-sm text-emerald-800">Saved.</p>}
        {sp.memError && <p className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-800">{sp.memError}</p>}
        <form action={addMemoryAction} className="rounded-lg bg-slate-50 p-3">
          <input type="hidden" name="key" value={key} />
          <MemoryFields />
          <button className="mt-2 rounded-lg bg-violet-700 px-3 py-1.5 text-sm font-medium text-white">Teach {def.name}</button>
        </form>
        {live.length === 0 ? <p className="text-sm text-slate-600">Nothing taught yet.</p> : (
          <ul className="space-y-2">
            {live.map((m) => (
              <li key={m.id} className="rounded-lg border border-slate-100 p-3 text-sm">
                <p className="text-slate-800">{m.text}</p>
                <p className="mt-1 text-xs text-slate-500">{m.kind === "temporary" && m.expiresAt ? `Temporary, until ${when(m.expiresAt)}` : "Permanent"} · {m.source === "feedback" ? "from your feedback" : "added by you"} · {when(m.createdAt)}</p>
                <details className="mt-1">
                  <summary className="cursor-pointer text-xs text-violet-700">Edit, delete or history</summary>
                  <form action={editMemoryAction} className="mt-2">
                    <input type="hidden" name="key" value={key} /><input type="hidden" name="id" value={m.id} />
                    <MemoryFields text={m.text} kind={m.kind} expires={m.expiresAt ? dayOf(m.expiresAt) : ""} />
                    <div className="mt-2 flex gap-2">
                      <button name="op" value="save" className="rounded-lg bg-violet-700 px-3 py-1.5 text-xs font-medium text-white">Save</button>
                      <button name="op" value="delete" className="rounded-lg border border-red-300 px-3 py-1.5 text-xs font-medium text-red-700">Delete</button>
                    </div>
                  </form>
                  <ul className="mt-2 space-y-1 text-xs text-slate-600">
                    {m.versions.map((v, vi) => (
                      <li key={v.id} className="flex flex-wrap items-baseline gap-2">
                        <span>{when(v.at)} · {v.action}: &ldquo;{v.text}&rdquo;{v.kind === "temporary" && v.expiresAt ? ` (until ${dayOf(v.expiresAt)})` : ""}</span>
                        {vi > 0 && v.action !== "delete" && v.text !== m.text && (
                          <form action={editMemoryAction}><input type="hidden" name="key" value={key} /><input type="hidden" name="id" value={m.id} /><input type="hidden" name="versionId" value={v.id} />
                            <button name="op" value="revert" className="text-violet-700 underline">Use this wording</button></form>
                        )}
                      </li>
                    ))}
                  </ul>
                </details>
              </li>
            ))}
          </ul>
        )}
        {ended.length > 0 && (
          <details className="text-sm">
            <summary className="cursor-pointer text-slate-600">{ended.length} deleted or expired</summary>
            <ul className="mt-2 space-y-1">
              {ended.map((m) => (
                <li key={m.id} className="flex flex-wrap items-baseline gap-2 text-slate-600">
                  <span className="line-through">{m.text}</span><span className="text-xs">{!m.active ? "deleted" : "expired"}</span>
                  {!m.active && <form action={editMemoryAction}><input type="hidden" name="key" value={key} /><input type="hidden" name="id" value={m.id} /><button name="op" value="restore" className="text-xs text-violet-700 underline">Restore</button></form>}
                </li>
              ))}
            </ul>
          </details>
        )}
      </section>

      <form action={saveAgentAction} className="space-y-3 rounded-xl border border-slate-200 bg-white p-4">
        <input type="hidden" name="key" value={key} />
        <h2 className="font-semibold text-slate-900">Settings</h2>
        <label className="flex items-center gap-2 text-sm text-slate-800"><input type="checkbox" name="enabled" defaultChecked={agent.enabled} /> On (Claude-powered reports)</label>
        <div className="grid gap-3 sm:grid-cols-2">
          <label className="block text-sm text-slate-800">Schedule
            <select name="schedule" defaultValue={agent.schedule ?? ""} className={input}>
              <option value="daily_6am">Daily report at 6:00 AM Arizona</option><option value="">Manual only</option>
            </select>
          </label>
          <label className="block text-sm text-slate-800">Authority level
            <select name="level" defaultValue={String(agent.authorityLevel)} className={input}>
              {AUTHORITY_LEVELS.map((l) => <option key={l.level} value={l.level} disabled={!l.built}>{l.level}: {l.name}{l.built ? "" : " (not built yet)"}</option>)}
            </select>
          </label>
        </div>
        <label className="block text-sm text-slate-800">Model
          <select name="model" defaultValue={agent.model} className={input}>
            {MODELS.map((m) => <option key={m} value={m}>{m} (${PRICES[m].in} / ${PRICES[m].out} per million tokens)</option>)}
          </select>
        </label>
        <div className="grid gap-3 sm:grid-cols-3">
          <label className="block text-sm text-slate-800">Own monthly limit ($, optional)
            <input name="budget" inputMode="decimal" defaultValue={agent.monthlyBudgetUsd || ""} placeholder="Shares the all-agents limit" className={input} />
          </label>
          <label className="block text-sm text-slate-800">Max output tokens per run
            <input name="maxOut" inputMode="numeric" defaultValue={agent.maxOutputTokens} className={input} />
          </label>
          <label className="block text-sm text-slate-800">Max input tokens per run
            <input name="maxIn" inputMode="numeric" defaultValue={agent.maxInputTokens} className={input} />
          </label>
        </div>
        <label className="block text-sm text-slate-800">Extra instructions (optional)
          <textarea name="instructions" defaultValue={agent.instructions} rows={3} maxLength={2000} className={input} placeholder="For example: focus on Tucson jobs" />
        </label>
        <button className="rounded-lg bg-violet-700 px-4 py-2 text-sm font-medium text-white">Save settings</button>
      </form>

      <RunLog runs={runs} timeZone={AZ} />
    </div>
  );
}
