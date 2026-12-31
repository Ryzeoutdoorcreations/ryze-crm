import Link from "next/link";
import { db } from "@/lib/db";
import { getSetting } from "@/lib/settings";
import { requireCommandCenter } from "@/lib/command-center/access";
import { actualFor, missingData, type Metrics } from "@/lib/command-center/metrics";
import { loadTargets } from "@/lib/command-center/targets";
import { AZ, azMonth, judge, monthElapsed, RULES, TARGETS, type TargetStatus, type TargetUnit } from "@/lib/command-center/core";
import { alertStatusAction, refreshAction, stopAllAction } from "./actions";

export const dynamic = "force-dynamic";

const usd = (n: number) => new Intl.NumberFormat("en-US", { style: "currency", currency: "USD", maximumFractionDigits: 0 }).format(n);
const fmt = (n: number, u: TargetUnit) => (u === "usd" ? usd(n) : u === "pct" ? `${n}%` : n.toLocaleString("en-US"));
const when = (d: Date) => d.toLocaleString("en-US", { timeZone: AZ, weekday: "short", month: "short", day: "numeric", hour: "numeric", minute: "2-digit" });
const STATUS: Record<TargetStatus, { label: string; cls: string }> = {
  no_target: { label: "No target", cls: "bg-slate-100 text-slate-600" },
  ahead: { label: "Ahead of pace", cls: "bg-emerald-100 text-emerald-800" },
  on_track: { label: "On pace", cls: "bg-emerald-50 text-emerald-700" },
  behind: { label: "Behind pace", cls: "bg-red-100 text-red-800" },
  at_or_above: { label: "At or above", cls: "bg-emerald-100 text-emerald-800" },
  below: { label: "Below", cls: "bg-amber-100 text-amber-900" },
};
/** APEX and ATLAS are built (phase 2, shadow mode, off); the rest come later. LEDGER deferred by David 2026-12-18. */
const AGENTS = [
  { key: "apex", name: "APEX", title: "Sales Director", built: true }, { key: "atlas", name: "ATLAS", title: "Director of Operations", built: true },
  { key: "ledger", name: "LEDGER", title: "Financial Controller", built: false }, { key: "scout", name: "SCOUT", title: "Marketing Director", built: false },
  { key: "sage", name: "SAGE", title: "Training Director", built: false }, { key: "shield", name: "SHIELD", title: "Quality Control Director", built: false },
];

/**
 * AI Command Center, phase 1 (David 2026-12-18). Owner only. Verified numbers against targets, rule-based alerts and the
 * emergency switch. No AI runs here and nothing is sent to anyone: numbers refresh only when the Owner taps Refresh.
 */
export default async function CommandCenter({ searchParams }: { searchParams: Promise<{ refreshed?: string; found?: string; resolved?: string }> }) {
  await requireCommandCenter();
  const sp = await searchParams;
  const [snap, alerts, stopped, dismissed] = await Promise.all([
    db.metricSnapshot.findFirst({ orderBy: { createdAt: "desc" } }),
    db.businessAlert.findMany({ where: { status: "open" }, orderBy: [{ lastSeenAt: "desc" }], take: 200 }),
    getSetting("agents.stopAll"),
    db.businessAlert.count({ where: { status: "dismissed" } }),
  ]);
  const agentRows = await db.agent.findMany({ select: { key: true, enabled: true, schedule: true } });
  const m = (snap?.data ?? null) as Metrics | null;
  // Numbers last refreshed in an earlier month are judged against that month's targets, at its end.
  const month = m?.month ?? azMonth();
  const elapsed = month < azMonth() ? 1 : monthElapsed();
  const targets = await loadTargets(month);
  const target = (key: string, userId = "") => targets.find((t) => t.key === key && t.userId === userId)?.value ?? null;
  const missing = await missingData(m, targets);
  const sorted = [...alerts].sort((a, b) => (a.severity === b.severity ? 0 : a.severity === "critical" ? -1 : 1));
  const isStopped = Number(stopped) === 1;

  return (
    <div className="mx-auto min-w-0 max-w-5xl space-y-4">
      <header className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <h1 className="text-2xl font-bold text-slate-900">AI Command Center</h1>
          <p className="text-sm text-slate-600">Verified numbers, targets, rule alerts and your AI department managers.</p>
        </div>
        <form action={stopAllAction} className="shrink-0">
          <input type="hidden" name="stop" value={isStopped ? "0" : "1"} />
          <button className={`rounded-xl border-2 px-4 py-2 text-sm font-semibold ${isStopped ? "border-emerald-600 bg-emerald-50 text-emerald-800" : "border-red-600 bg-red-50 text-red-800"}`}>
            {isStopped ? "▶ Allow agents again" : "■ Stop all agents"}</button>
          <p className="mt-1 max-w-[16rem] text-xs text-slate-500">{isStopped ? "All AI agents are stopped." : "Stops every AI agent run, previews too. Onyx is not affected."}</p>
        </form>
      </header>

      <section className="flex flex-wrap items-center gap-3 rounded-2xl border border-slate-200 bg-white p-4">
        <form action={refreshAction}><button className="rounded-lg bg-violet-700 px-4 py-2 text-sm font-medium text-white">Refresh numbers</button></form>
        <p className="min-w-0 flex-1 text-sm text-slate-600">
          {snap ? <>Numbers as of <b>{when(snap.createdAt)}</b>{+snap.checkedAt !== +snap.createdAt ? <>; checked again {when(snap.checkedAt)} and nothing had changed</> : null}.</> : "No numbers yet. Tap Refresh numbers."}
          {sp.refreshed && <span className="block text-xs text-slate-500">{sp.refreshed === "same" ? "Same numbers as last time, so no new snapshot was stored." : "New snapshot saved."} Rules found {sp.found ?? 0} problem{sp.found === "1" ? "" : "s"}{Number(sp.resolved) ? `, ${sp.resolved} cleared since last check` : ""}.</span>}
        </p>
        <Link href="/command-center/targets" className="text-sm font-medium text-violet-700">Set targets ›</Link>
      </section>

      {m && (
        <section className="space-y-2">
          <h2 className="font-semibold text-slate-900">Company targets <span className="ml-1 rounded-full bg-sky-100 px-2 py-0.5 text-xs font-medium text-sky-800">Verified</span></h2>
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {TARGETS.map((t) => {
              const actual = actualFor(t, m);
              const j = judge(actual, target(t.key), t.kind, elapsed);
              const s = STATUS[j.status];
              return (
                <div key={t.key} className="min-w-0 rounded-xl border border-slate-200 bg-white p-4">
                  <p className="text-xs text-slate-500">{t.label}</p>
                  <p className="text-2xl font-bold tabular-nums text-slate-900">{fmt(actual, t.unit)}</p>
                  <p className="text-xs text-slate-500">{j.target == null ? "No target set" : t.kind === "cumulative" ? `Goal ${fmt(j.target, t.unit)} · by now ${fmt(j.expected ?? 0, t.unit)}` : `Target ${fmt(j.target, t.unit)}`}</p>
                  <span className={`mt-2 inline-block rounded-full px-2 py-0.5 text-xs font-medium ${s.cls}`}>{s.label}</span>
                </div>
              );
            })}
          </div>
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            {[
              ["Open pipeline", `${usd(m.pipeline.value)}`, `${m.pipeline.deals} open deals`],
              ["Owed to Ryze", usd(m.cash.owed), `${usd(m.cash.owed30)} is 30+ days, ${usd(m.cash.owed60)} 60+`],
              ["Leads at risk", `${m.leads.untouched + m.leads.cold}`, `${m.leads.untouched} not contacted, ${m.leads.cold} going cold; ${m.leads.atRisk} deals stalled (${usd(m.leads.atRiskValue)})`],
              ["Reviews, last 30 days", m.reviews.avg == null ? "None" : `${m.reviews.avg} ★`, `${m.reviews.count} reviews, ${m.reviews.low} at 3 stars or less`],
            ].map(([a, b, c]) => (
              <div key={a} className="min-w-0 rounded-xl bg-slate-50 p-3"><p className="text-xs text-slate-500">{a}</p><p className="text-lg font-bold tabular-nums text-slate-900">{b}</p><p className="text-xs text-slate-500">{c}</p></div>
            ))}
          </div>
          <p className="text-xs text-slate-500">Margin: {m.margin.margin}% across {m.margin.jobs} job{m.margin.jobs === 1 ? "" : "s"} sold this month; {m.margin.below} under the {m.margin.floor}% floor. Same math as Reports › Profit per job.</p>
        </section>
      )}

      <section className="rounded-2xl border border-slate-200 bg-white p-4">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h2 className="font-semibold text-slate-900">Problems found by rules <span className="ml-1 rounded-full bg-slate-100 px-2 py-0.5 text-sm">{alerts.length}</span></h2>
          <p className="text-xs text-slate-500">Plain checks, no AI. {dismissed ? `${dismissed} dismissed.` : ""}</p>
        </div>
        {sorted.length ? (
          <ul className="mt-2 divide-y divide-slate-100">
            {sorted.map((a) => (
              <li key={a.id} className="flex items-start gap-3 py-2.5">
                <span className={`mt-1 h-2.5 w-2.5 shrink-0 rounded-full ${a.severity === "critical" ? "bg-red-500" : "bg-amber-500"}`} aria-label={a.severity} />
                <div className="min-w-0 flex-1">
                  {a.link ? <Link href={a.link} className="block font-medium text-slate-900">{a.title}</Link> : <p className="font-medium text-slate-900">{a.title}</p>}
                  <p className="text-xs text-slate-500">{RULES[a.rule as keyof typeof RULES] ?? a.rule} · {a.detail}</p>
                </div>
                <form action={alertStatusAction}><input type="hidden" name="id" value={a.id} /><input type="hidden" name="status" value="dismissed" />
                  <button className="shrink-0 rounded-md border border-slate-300 px-2 py-1 text-xs text-slate-600">Dismiss</button></form>
              </li>
            ))}
          </ul>
        ) : <p className="mt-2 text-sm text-emerald-700">{snap ? "Nothing found on the last check." : "Tap Refresh numbers to run the checks."}</p>}
      </section>

      {m && m.reps.length > 0 && (
        <section className="overflow-x-auto rounded-2xl border border-slate-200 bg-white p-4">
          <h2 className="font-semibold text-slate-900">Sales reps this month <span className="ml-1 rounded-full bg-sky-100 px-2 py-0.5 text-xs font-medium text-sky-800">Verified</span></h2>
          <table className="mt-2 w-full min-w-[32rem] text-sm">
            <thead><tr className="text-left text-xs text-slate-500"><th className="py-1">Rep</th><th>Sits</th><th>Sales</th><th>Close rate</th><th>Revenue</th></tr></thead>
            <tbody className="divide-y divide-slate-100">
              {m.reps.map((r) => {
                const cr = judge(r.closeRate, target("close_rate", r.id) ?? target("close_rate"), "level", elapsed);
                const rv = judge(r.revenue, target("revenue_month", r.id), "cumulative", elapsed);
                return (
                  <tr key={r.id}><td className="py-1.5 font-medium text-slate-900">{r.name}</td><td className="tabular-nums">{r.sits}</td><td className="tabular-nums">{r.sales}</td>
                    <td className="tabular-nums">{r.closeRate}% {cr.target != null && <span className={`ml-1 rounded-full px-1.5 text-xs ${STATUS[cr.status].cls}`}>{STATUS[cr.status].label}</span>}</td>
                    <td className="tabular-nums">{usd(r.revenue)} {rv.target != null && <span className={`ml-1 rounded-full px-1.5 text-xs ${STATUS[rv.status].cls}`}>{STATUS[rv.status].label}</span>}</td></tr>
                );
              })}
            </tbody>
          </table>
        </section>
      )}

      <section className="rounded-2xl border border-amber-200 bg-amber-50 p-4">
        <h2 className="font-semibold text-amber-950">Missing or not final</h2>
        <ul className="mt-1 list-disc space-y-1 pl-5 text-sm text-amber-900">{missing.map((x) => <li key={x}>{x}</li>)}</ul>
      </section>

      <section className="grid gap-3 sm:grid-cols-2">
        <Link href="/command-center/apex" className="rounded-xl border border-violet-200 bg-violet-50 p-4 hover:border-violet-400">
          <p className="font-semibold text-slate-900">Apex scorecard &amp; briefing ›</p>
          <p className="text-sm text-slate-600">Weekly rep scores (frozen Tuesday 5 PM), exceptions and the 13 briefing items.</p>
        </Link>
        <Link href="/command-center/carter" className="rounded-xl border border-violet-200 bg-violet-50 p-4 hover:border-violet-400">
          <p className="font-semibold text-slate-900">Carter sales recovery ›</p>
          <p className="text-sm text-slate-600">72-hour handoff board in shadow mode. No customer contact.</p>
        </Link>
        <Link href="/command-center/atlas" className="rounded-xl border border-violet-200 bg-violet-50 p-4 hover:border-violet-400">
          <p className="font-semibold text-slate-900">ATLAS production board ›</p>
          <p className="text-sm text-slate-600">Handoff and install-readiness checks, margin bands and policy. Shadow mode, read only.</p>
        </Link>
      </section>

      <section className="space-y-2">
        <div className="flex items-baseline justify-between gap-2">
          <h2 className="font-semibold text-slate-900">AI agents</h2>
          <Link href="/command-center/agents" className="text-sm font-medium text-violet-700">Agents, budgets and run log ›</Link>
        </div>
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {AGENTS.map((a) => a.built ? (
            <Link key={a.name} href={`/command-center/agents/${a.key}`} className="rounded-xl border border-slate-200 bg-white p-4 hover:border-violet-300">
              <p className="font-semibold text-slate-900">{a.name}</p><p className="text-sm text-slate-600">{a.title}</p>
              <p className="mt-2 text-xs text-slate-500">{(() => { const r = agentRows.find((x) => x.key === a.key); return !r?.enabled ? "Off" : r.schedule === "daily_6am" ? "On · daily 6 AM report" : "On · manual only"; })()}{isStopped ? " · stopped" : ""}</p>
            </Link>
          ) : (
            <div key={a.name} className="rounded-xl border border-dashed border-slate-300 bg-white p-4 opacity-80">
              <p className="font-semibold text-slate-900">{a.name}</p><p className="text-sm text-slate-600">{a.title}</p>
              <p className="mt-2 text-xs text-slate-500">Not built yet{isStopped ? " · stopped" : ""}</p>
            </div>
          ))}
        </div>
      </section>
    </div>
  );
}
