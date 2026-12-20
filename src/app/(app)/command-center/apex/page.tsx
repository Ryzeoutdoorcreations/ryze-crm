import Link from "next/link";
import { requireCommandCenter } from "@/lib/command-center/access";
import { buildBriefing } from "@/lib/apex/briefing";
import { lastSnapshotTime, snapshotRows, snapshotWeeks } from "@/lib/apex/snapshot";
import { ACCOUNTABILITY, BAND_LABEL, CLASS_LABEL, POLICY_VERSION, show, type Scorecard, type ScoreClass } from "@/lib/apex/score";
import { APEX_TRACKING_START } from "@/lib/apex/inputs";
import { freezeNowAction } from "./actions";

export const dynamic = "force-dynamic";

const AZ = "America/Phoenix";
const usd = (n: number) => new Intl.NumberFormat("en-US", { style: "currency", currency: "USD", maximumFractionDigits: 0 }).format(n);
const when = (d: Date) => d.toLocaleString("en-US", { timeZone: AZ, weekday: "short", month: "short", day: "numeric", hour: "numeric", minute: "2-digit" });
const CLS: Record<ScoreClass, string> = { unacceptable: "bg-red-100 text-red-800", needs_improvement: "bg-amber-100 text-amber-900", meets: "bg-sky-100 text-sky-800", exceeds: "bg-emerald-100 text-emerald-800", elite: "bg-violet-100 text-violet-800" };
const PROD_LABEL = { revenue: "Revenue", closeRate: "Close rate", avgTicket: "Avg ticket" } as const;
const prodValue = (k: keyof typeof PROD_LABEL, v: number) => (k === "closeRate" ? `${show(v)}%` : usd(v));

function Total({ card }: { card: Scorecard }) {
  if (card.total != null && card.scoreClass) return <span className="flex flex-wrap items-center gap-2"><b className="text-lg text-slate-900">{show(card.total)}</b><span className={`rounded-full px-2 py-0.5 text-xs font-medium ${CLS[card.scoreClass]}`}>{CLASS_LABEL[card.scoreClass]}</span></span>;
  return <span className="flex flex-wrap items-center gap-2"><b className="text-slate-700">{show(card.earned)} / {show(card.measurable)}</b><span className="rounded-full bg-slate-100 px-2 py-0.5 text-xs font-medium text-slate-600">Provisional</span></span>;
}

/**
 * Apex scorecard + briefing (Apex manual v1.0, David 2026-12-20). Owner only, internal. Verified numbers from RyzeOS:
 * nothing here messages reps or customers, and no PIP or disciplinary step is taken (those stay off until David authorizes).
 */
export default async function ApexPage({ searchParams }: { searchParams: Promise<{ frozen?: string; week?: string }> }) {
  await requireCommandCenter();
  const sp = await searchParams;
  const [b, weeks] = await Promise.all([buildBriefing(), snapshotWeeks()]);
  const week = sp.week ? weeks.find((w) => w.toISOString() === sp.week) ?? weeks[0] : weeks[0];
  const frozen = week ? await snapshotRows(week) : [];
  const due = lastSnapshotTime();
  const dueFrozen = weeks.some((w) => +w === +due);

  return (
    <div className="mx-auto min-w-0 max-w-5xl space-y-4">
      <header className="space-y-1">
        <Link href="/command-center" className="text-sm text-violet-700">‹ AI Command Center</Link>
        <h1 className="text-2xl font-bold text-slate-900">Apex · Sales director</h1>
        <p className="text-sm text-slate-600">Weekly scorecard, exceptions and the 6 AM briefing items, from verified RyzeOS numbers. Rolling 30 days, Arizona time. Policy {POLICY_VERSION}.</p>
        <p className="rounded-lg bg-amber-50 px-3 py-2 text-xs text-amber-900">Internal only. Reps don&apos;t see this yet, nothing is sent to anyone, and PIPs / disciplinary recommendations are off until you authorize them.</p>
      </header>

      <section className="space-y-2">
        <h2 className="font-semibold text-slate-900">Briefing <span className="text-sm font-normal text-slate-500">as of {when(b.asOf)}</span></h2>
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          <Tile n={1} title="Yesterday" value={usd(b.yesterday.revenue)} sub={`${b.yesterday.sales} sales · ${b.yesterday.sits} sits · ${b.yesterday.closeRate}% close`} />
          <Tile n={2} title="Month to date vs goal" value={`${usd(b.month.revenue)} of ${usd(b.goal)}`} sub={`${b.goalFromTarget ? "Goal from Targets" : "Default $200K goal (set one in Targets)"} · ${usd(b.month.remaining)} to go · ${usd(b.month.perDay)}/day needed over ${b.month.daysLeft} days`} />
          <Tile n={3} title="Projected month end" value={b.month.projection == null ? "Not enough days yet" : usd(b.month.projection)} sub={b.month.projection == null ? "" : `${b.month.insufficient ? "⚠ Only " + b.month.daysDone + " completed days, low confidence · " : ""}Gap to goal ${usd(b.month.gap)}`} />
          <Tile n={5} title="Today's sales appointments" value={String(b.todayAppts)} />
          <Tile n={6} title="Open estimates" value={usd(b.open.value)} sub={`${b.open.count} sent, not signed`} />
          <Tile n={7} title="Overdue follow-ups" value={String(b.overdue)} sub="Follow-up tasks past due, not done" />
          <Tile n={8} title="Discounts & MOD (30 days)" value={`${b.discounts.rep + b.discounts.mgr} of ${b.discounts.sold} sales discounted`} sub={`${usd(b.discounts.dollars)} total · ${b.discounts.mgr} manager-approved · MOD ${b.mod.done}/${b.mod.req} required calls made`} />
          <Tile n={9} title="Accountability exceptions" value={String(b.exceptions.length)} sub="Listed below" />
          <Tile n={10} title="Coaching & training gaps" value="Missing" sub="Siro scorecards + Academy deadlines not connected to Apex yet" />
          <Tile n={11} title="Active PIPs" value="Off" sub="Personnel decisions need your authorization" />
          <Tile n={12} title="Milestones this month" value={b.achievements.length ? b.achievements.map((a) => `${a.rep} ${usd(a.milestone)}+`).join(", ") : "None yet"} />
          <Tile n={13} title="Three priorities" value="From the APEX report" sub="The 6 AM APEX agent report writes these" href="/command-center/agents/apex" />
        </div>
        <div className="rounded-2xl border border-slate-200 bg-white p-4 text-sm">
          <p className="font-medium text-slate-900">Carter (shadow mode)</p>
          <p className="text-slate-600">{b.carter.wouldTransfer} deals would be with Carter ({usd(b.carter.wouldTransferValue)}) · {b.carter.repExclusive} inside the rep&apos;s 72 hours · {b.carter.highValueAtRisk} at $20K+ · {b.carter.missedFollowUp} missed rep follow-ups. <Link href="/command-center/carter" className="font-medium text-violet-700">Open Carter ›</Link></p>
        </div>
      </section>

      <section className="space-y-2">
        <h2 className="font-semibold text-slate-900">4 · Live scorecard <span className="text-sm font-normal text-slate-500">rolling 30 days</span></h2>
        {!b.cards.length && <p className="text-sm text-slate-500">No active Sales Reps.</p>}
        <div className="space-y-2">
          {b.cards.map((c) => (
            <details key={c.id} className="rounded-2xl border border-slate-200 bg-white p-4">
              <summary className="flex cursor-pointer flex-wrap items-center justify-between gap-2">
                <span className="font-medium text-slate-900">{c.rank ? `#${c.rank} ` : ""}{c.name}</span>
                <Total card={c.card} />
              </summary>
              <div className="mt-3 grid gap-3 text-sm md:grid-cols-2">
                <div>
                  <p className="font-medium text-slate-800">Production (70)</p>
                  <ul className="mt-1 space-y-1">{c.card.production.map((p) => (
                    <li key={p.key} className="flex justify-between gap-2"><span>{PROD_LABEL[p.key]}: {prodValue(p.key, p.value)} <span className="text-slate-500">· {BAND_LABEL[p.band]}</span></span>
                      <span>{p.measurable ? `${show(p.points)} / ${p.max}` : <span className="text-slate-500">{p.why}</span>}</span></li>))}</ul>
                  <p className="mt-1 text-xs text-slate-500">Close rate = {c.inputs.won} won ÷ {c.inputs.scheduled} scheduled (cancellations and no-shows in, reschedules once). {c.inputs.sits} sits, {c.inputs.sales} sales.</p>
                </div>
                <div>
                  <p className="font-medium text-slate-800">Accountability (30)</p>
                  <ul className="mt-1 space-y-1">{c.card.accountability.map((a) => (
                    <li key={a.key} className="flex justify-between gap-2"><span>{ACCOUNTABILITY[a.key].label}: {a.ratio.required == null ? "not recorded" : `${a.ratio.done} / ${a.ratio.required}`}</span>
                      <span>{a.status === "scored" ? `${show(a.points!)} / ${a.max}` : a.status === "inapplicable" ? <span className="text-slate-500">no events</span> : <span className="text-amber-700">unknown</span>}</span></li>))}</ul>
                  {c.card.accountabilityPoints != null && <p className="mt-1 text-xs text-slate-500">Accountability total {show(c.card.accountabilityPoints)} / 30{c.card.accountability.some((a) => a.status === "inapplicable") ? " (scaled for categories with no events)" : ""}.</p>}
                </div>
              </div>
              {(c.card.missing.length > 0 || c.notes.length > 0) && <ul className="mt-2 list-disc pl-5 text-xs text-slate-500">{[...c.card.missing.map((m) => `Missing: ${m}`), ...c.notes].map((m) => <li key={m}>{m}</li>)}</ul>}
            </details>
          ))}
        </div>
      </section>

      <section className="space-y-2">
        <h2 className="font-semibold text-slate-900">Exceptions</h2>
        {!b.exceptions.length ? <p className="text-sm text-slate-500">None right now.</p> : (
          <ul className="divide-y divide-slate-100 rounded-2xl border border-slate-200 bg-white">
            {b.exceptions.map((e, i) => <li key={i} className="flex flex-wrap items-start gap-2 p-3 text-sm">
              <span className={`rounded-full px-2 py-0.5 text-xs font-medium ${e.severity === "critical" ? "bg-red-100 text-red-800" : "bg-amber-100 text-amber-900"}`}>{e.rule}</span>
              <span className="min-w-0 flex-1"><b>{e.rep}</b>: {e.fact}</span></li>)}
          </ul>)}
      </section>

      <section className="space-y-2">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="font-semibold text-slate-900">Official weekly snapshots <span className="text-sm font-normal text-slate-500">frozen Tuesday 5 PM</span></h2>
          {!dueFrozen && <form action={freezeNowAction}><button className="rounded-lg border border-violet-700 px-3 py-1.5 text-sm font-medium text-violet-700">Freeze {when(due)} now</button></form>}
        </div>
        {sp.frozen && <p className="text-xs text-slate-500">{sp.frozen === "already" ? "That week was already frozen." : `Frozen ${sp.frozen} scorecards.`}</p>}
        {weeks.length > 1 && <div className="flex flex-wrap gap-2 text-xs">{weeks.map((w) => <Link key={w.toISOString()} href={`?week=${w.toISOString()}`} className={`rounded-full border px-2.5 py-1 ${week && +w === +week ? "border-violet-700 bg-violet-700 text-white" : "border-slate-300"}`}>{w.toLocaleDateString("en-US", { timeZone: AZ, month: "short", day: "numeric" })}</Link>)}</div>}
        {!frozen.length ? <p className="text-sm text-slate-500">No week frozen yet. The first runs Tuesday at 5 PM.</p> : (
          <table className="w-full overflow-hidden rounded-2xl border border-slate-200 bg-white text-sm">
            <thead className="bg-slate-50 text-left text-xs text-slate-500"><tr><th className="p-2">Rank</th><th className="p-2">Rep</th><th className="p-2">Score</th><th className="p-2">Class</th></tr></thead>
            <tbody>{frozen.map((r) => <tr key={r.id} className="border-t border-slate-100"><td className="p-2">{r.rank ?? "—"}</td><td className="p-2">{r.repName}</td>
              <td className="p-2">{r.total != null ? show(r.total) : `${show(r.earned)} / ${show(r.measurable)} provisional`}</td><td className="p-2">{r.scoreClass ? CLASS_LABEL[r.scoreClass as ScoreClass] : "—"}</td></tr>)}</tbody>
          </table>)}
      </section>

      <p className="text-xs text-slate-500">How it&apos;s measured: sales use the same rule as Reports (signed contract that still counts). &quot;Completed&quot; = the appointment&apos;s booked end. Punctuality from Start appointment (5 minutes grace). On My Way must be tapped before the start. Debrief within 15 minutes of the end (signed at the appointment counts). Follow-up = call by hour 48 (and a text if unanswered) after each unsold appointment, plus scheduled follow-ups, verified from logged call taps and texts since {APEX_TRACKING_START.toLocaleDateString("en-US", { timeZone: AZ })}. MOD = the no-sale debrief&apos;s new MOD question, plus sold deals with a discount over 10%.</p>
    </div>
  );
}

function Tile({ n, title, value, sub, href }: { n: number; title: string; value: string; sub?: string; href?: string }) {
  const body = (<><p className="text-xs text-slate-500">{n} · {title}</p><p className="mt-0.5 font-semibold text-slate-900">{value}</p>{sub && <p className="text-xs text-slate-500">{sub}</p>}</>);
  return href ? <Link href={href} className="block rounded-2xl border border-slate-200 bg-white p-3">{body}</Link> : <div className="rounded-2xl border border-slate-200 bg-white p-3">{body}</div>;
}
