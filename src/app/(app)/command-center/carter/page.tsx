import Link from "next/link";
import { db } from "@/lib/db";
import { requireCommandCenter } from "@/lib/command-center/access";
import { carterShadow, SHADOW_DAYS } from "@/lib/carter/shadow";
import { carterSpend, carterSwitches, WHY } from "@/lib/carter/live";
import { CARTER_CAP, type CycleState } from "@/lib/carter/cycle";
import { approveAction, caseAction, skipAction, switchAction, takeOverAction, testAction, writeNowAction } from "./actions";

export const dynamic = "force-dynamic";

const AZ = "America/Phoenix";
const usd = (n: number) => new Intl.NumberFormat("en-US", { style: "currency", currency: "USD", maximumFractionDigits: 0 }).format(n);
const when = (d: Date) => d.toLocaleString("en-US", { timeZone: AZ, weekday: "short", month: "short", day: "numeric", hour: "numeric", minute: "2-digit" });
const STATE: Record<CycleState, { label: string; cls: string }> = {
  rep_exclusive: { label: "Rep's window", cls: "bg-sky-100 text-sky-800" },
  would_transfer: { label: "Past 72 hours", cls: "bg-violet-100 text-violet-800" },
  protected: { label: "Protected (pending)", cls: "bg-emerald-50 text-emerald-800" },
  sold: { label: "Sold", cls: "bg-emerald-100 text-emerald-800" },
  closed: { label: "Closed", cls: "bg-slate-100 text-slate-600" },
  future: { label: "Future opportunity", cls: "bg-amber-50 text-amber-800" },
  hold: { label: "Hold for review", cls: "bg-red-100 text-red-800" },
};
const MSG: Record<string, string> = { draft: "not sent yet", approved: "approved", sending: "sending", sent: "sent", skipped: "skipped", cancelled: "cancelled", failed: "didn't go out" };
const FU = { compliant: "✅ Followed up", missed: "❌ Missed follow-up", pending: "⏳ Follow-up due", unknown: "? Unknown" } as const;

/**
 * Carter's desk (David 2026-12-27). Owner only. Top: his switches (all start off). Then the texts waiting for a yes, the
 * deals he has, and what the 72-hour rule says about every other unsold sales appointment (shared rules v1.0).
 */
export default async function CarterPage({ searchParams }: { searchParams: Promise<{ show?: string; done?: string; error?: string }> }) {
  const { user } = await requireCommandCenter();
  const sp = await searchParams;
  const [{ rows, summary }, sw, spent, cases] = await Promise.all([carterShadow(), carterSwitches(), carterSpend(),
    db.carterCase.findMany({ where: { status: { in: ["active", "paused"] } }, orderBy: { takenAt: "desc" }, include: {
      opportunity: { select: { value: true, customerId: true, customer: { select: { displayName: true, isTest: true } },
        activities: { where: { type: "carter", body: { startsWith: WHY } }, orderBy: { occurredAt: "desc" }, take: 1, select: { body: true } } } },
      messages: { orderBy: { createdAt: "desc" }, select: { id: true, step: true, body: true, status: true, error: true, sendAt: true, sentAt: true, replyToId: true } } } })]);
  const waiting = cases.flatMap((c) => c.messages.filter((m) => m.status === "draft").map((m) => ({ ...m, c }))).sort((a, b) => Number(!!b.replyToId) - Number(!!a.replyToId));
  const asked = await db.textMessage.findMany({ where: { id: { in: waiting.flatMap((m) => m.replyToId ?? []) } }, select: { id: true, body: true } });
  const reps = new Map((await db.user.findMany({ where: { id: { in: cases.flatMap((c) => c.repId ?? []) } }, select: { id: true, name: true } })).map((u) => [u.id, u.name]));
  const his = new Set(cases.map((c) => c.opportunityId));
  const filter = (sp.show ?? "open") as "open" | "all";
  const list = filter === "all" ? rows : rows.filter((r) => ["rep_exclusive", "would_transfer", "protected", "hold"].includes(r.cycle.state));

  return (
    <div className="mx-auto min-w-0 max-w-5xl space-y-4">
      <header className="space-y-1">
        <Link href="/command-center" className="text-sm text-violet-700">‹ AI Command Center</Link>
        <h1 className="text-2xl font-bold text-slate-900">Carter · Sales recovery <span className="ml-1 rounded-full bg-slate-100 px-2 py-0.5 align-middle text-xs font-medium text-slate-600">{sw.stopped ? "Stopped" : !sw.on ? "Off" : sw.sending ? "Live" : "On, not sending"}</span></h1>
        <p className="text-sm text-slate-600">After the rep&apos;s 72 hours Carter takes the deal off the rep&apos;s name, finds out why the customer didn&apos;t sign and works to get a manager or senior rep back out.</p>
      </header>
      <Link href="/command-center/carter/training" className="flex min-h-14 items-center justify-between gap-3 rounded-2xl border border-slate-200 bg-white px-4 py-3">
        <span><span className="block text-sm font-medium text-slate-900">Carter&apos;s training</span><span className="block text-xs text-slate-500">How he handles questions and objections, and a place to practice with him</span></span>
        <span aria-hidden className="text-slate-400">›</span>
      </Link>
      {sp.error && <p role="alert" className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-800">{sp.error}</p>}
      {sp.done && <p role="status" className="rounded-lg bg-emerald-50 px-3 py-2 text-sm text-emerald-900">{sp.done}</p>}

      <section className="divide-y divide-slate-100 rounded-2xl border border-slate-200 bg-white">
        {sw.stopped && <p className="p-3 text-sm text-red-700">The red stop switch in the AI Command Center is on, so Carter does nothing.</p>}
        <Switch k="on" on={sw.on} label="Carter" help="Works the deals you give him. Turn this off to stop him completely." />
        <Switch k="all" on={sw.all} label="Take every deal past 72 hours" help="Off: he only gets the deals you give him with Give to Carter." />
        <Switch k="sending" on={sw.sending} label="Send to customers" help="On: he texts and answers on his own. Off: he writes, but nothing goes to a customer."
          check="Our customers agreed to get texts from Ryze." />
        <p className="p-3 text-xs text-slate-500">Used this month: ${spent.toFixed(2)} of {usd(CARTER_CAP)}. He stops at the limit. Texts go out weekdays 9 AM to 7 PM and weekends 10 AM to 4 PM, never on federal holidays.</p>
      </section>

      {sw.on && <form action={testAction} className="flex flex-wrap items-end gap-3 rounded-2xl border border-slate-200 bg-white p-3">
        <label className="min-w-0 flex-1 basis-56 text-sm font-medium text-slate-900">Test Carter on your phone
          <input name="phone" type="tel" required defaultValue={user.phone ?? ""} placeholder="Your cell number" className="mt-1 block min-h-11 w-full rounded-lg border border-slate-300 px-3 text-base font-normal" />
        </label>
        <button className="min-h-11 rounded-lg bg-violet-700 px-4 text-sm font-medium text-white">Text me</button>
      </form>}

      <section className="space-y-2">
        <div className="flex items-center justify-between gap-3">
          <h2 className="text-lg font-semibold text-slate-900">Texts not sent yet ({waiting.length})</h2>
          {sw.on && <form action={writeNowAction}><button className="min-h-11 rounded-lg border border-slate-300 bg-white px-4 text-sm font-medium">Write now</button></form>}
        </div>
        {!waiting.length && <p className="rounded-2xl border border-slate-200 bg-white p-4 text-sm text-slate-500">Nothing is waiting. While sending is off, his texts show here first.</p>}
        {waiting.map((m) => (
          <form key={m.id} action={approveAction} className="space-y-2 rounded-2xl border border-slate-200 bg-white p-3">
            <input type="hidden" name="id" value={m.id} />
            <div className="flex flex-wrap items-center gap-2 text-sm">
              <Link href={`/customers/${m.c.opportunity.customerId}`} className="font-medium text-slate-900">{m.c.opportunity.customer.displayName}</Link>
              <span className="text-slate-500">{m.replyToId ? "Answer" : m.step! < 0 ? "Check-in" : `Day ${m.step}`} · {usd(Number(m.c.opportunity.value))}</span>
              {m.c.opportunity.customer.isTest && <span className="rounded-full bg-slate-100 px-2 py-0.5 text-xs text-slate-600">Practice</span>}
            </div>
            {m.replyToId && <p className="rounded-lg bg-slate-50 px-3 py-2 text-sm text-slate-700">They wrote: {asked.find((t) => t.id === m.replyToId)?.body}</p>}
            {m.error && <p className="text-sm text-red-700">{m.error}</p>}
            <textarea name="body" aria-label={`Text to ${m.c.opportunity.customer.displayName}`} defaultValue={m.body} rows={6} maxLength={1000} className="w-full rounded-lg border border-slate-300 p-3 text-base" />
            <div className="flex gap-2">
              <button className="min-h-11 flex-1 rounded-lg bg-violet-700 px-4 text-sm font-medium text-white">Send</button>
              <button formAction={skipAction} className="min-h-11 rounded-lg border border-slate-300 px-4 text-sm font-medium">Skip</button>
            </div>
          </form>
        ))}
      </section>

      {!!cases.length && <section className="space-y-2">
        <h2 className="text-lg font-semibold text-slate-900">Carter&apos;s deals ({cases.length})</h2>
        <ul className="divide-y divide-slate-100 rounded-2xl border border-slate-200 bg-white">
          {cases.map((c) => {
            const m = c.messages[0];
            return (
              <li key={c.id} className="flex flex-wrap items-center gap-2 p-3 text-sm">
                <div className="min-w-0 flex-1 basis-56">
                  <Link href={`/customers/${c.opportunity.customerId}`} className="font-medium text-slate-900">{c.opportunity.customer.displayName}</Link>
                  <p className="text-xs text-slate-500">{usd(Number(c.opportunity.value))}{c.repId ? ` · was ${reps.get(c.repId) ?? "a rep"}'s` : ""} · since {when(c.takenAt)}{c.status === "paused" ? ` · Paused: ${c.reason ?? "by a person"}` : ""}</p>
                  {c.opportunity.activities[0] && <p className="text-xs text-slate-700">{c.opportunity.activities[0].body}</p>}
                  {c.signal && <p className="text-xs font-medium text-emerald-700">{c.signal === "visit" ? "Wants a second visit: book a manager or senior rep" : c.signal === "interested" ? "Sounds ready to sign" : "Wants a person"}</p>}
                  {m && <p className="text-xs text-slate-500">Last text: {MSG[m.status] ?? m.status}{m.status === "approved" && m.sendAt ? ` for ${when(m.sendAt)}` : m.sentAt ? ` ${when(m.sentAt)}` : ""}{m.error && m.status !== "sent" ? ` (${m.error})` : ""}</p>}
                </div>
                <form action={caseAction} className="flex flex-wrap gap-2">
                  <input type="hidden" name="id" value={c.id} />
                  {c.repId && <button name="to" value="rep" className="min-h-11 rounded-lg border border-slate-300 px-3 text-sm font-medium">Give back to rep</button>}
                  <button name="to" value={c.status === "paused" ? "active" : "paused"} className="min-h-11 rounded-lg border border-slate-300 px-3 text-sm font-medium">{c.status === "paused" ? "Resume" : "I'll take over"}</button>
                  <button name="to" value="closed" className="min-h-11 rounded-lg border border-slate-300 px-3 text-sm font-medium">Done</button>
                </form>
              </li>
            );
          })}
        </ul>
      </section>}

      <h2 className="text-lg font-semibold text-slate-900">Every unsold appointment, last {SHADOW_DAYS} days</h2>

      <section className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
        <Stat label="Inside rep's 72 h" value={summary.repExclusive} />
        <Stat label="Past 72 hours" value={summary.wouldTransfer} sub={usd(summary.wouldTransferValue)} />
        <Stat label="$20K+ at risk now" value={summary.highValueAtRisk} />
        <Stat label="Missed rep follow-ups" value={summary.missedFollowUp} />
        <Stat label="Sold" value={summary.sold} />
        <Stat label="Signed, deposit/financing pending" value={summary.protected} />
        <Stat label="Hold for review" value={summary.hold} />
      </section>

      <div className="flex gap-2 text-sm">
        <Link href="?show=open" className={`rounded-full border px-3 py-1 ${filter === "open" ? "border-violet-700 bg-violet-700 text-white" : "border-slate-300"}`}>Open</Link>
        <Link href="?show=all" className={`rounded-full border px-3 py-1 ${filter === "all" ? "border-violet-700 bg-violet-700 text-white" : "border-slate-300"}`}>All ({rows.length})</Link>
      </div>

      <ul className="divide-y divide-slate-100 rounded-2xl border border-slate-200 bg-white">
        {!list.length && <li className="p-4 text-sm text-slate-500">Nothing here.</li>}
        {list.map((r) => (
          <li key={r.appointmentId} className="space-y-1 p-3 text-sm">
            <div className="flex flex-wrap items-center gap-2">
              <Link href={`/customers/${r.customerId}`} className="font-medium text-slate-900">{r.customer}</Link>
              <span className={`rounded-full px-2 py-0.5 text-xs font-medium ${STATE[r.cycle.state].cls}`}>{STATE[r.cycle.state].label}</span>
              {r.cycle.highValue && <span className="rounded-full bg-red-50 px-2 py-0.5 text-xs font-medium text-red-700">$20K+</span>}
              {r.optedOut && <span className="rounded-full bg-slate-800 px-2 py-0.5 text-xs font-medium text-white">Texted STOP</span>}
              <span className="ml-auto text-slate-700">{usd(r.value)}</span>
              {his.has(r.opportunityId!) ? <span className="text-xs font-medium text-violet-700">Carter has it</span>
                : sw.on && r.cycle.state === "would_transfer" && !r.optedOut && <form action={takeOverAction}><input type="hidden" name="id" value={r.opportunityId!} /><button className="min-h-11 rounded-lg border border-violet-300 px-3 text-sm font-medium text-violet-700">Give to Carter</button></form>}
            </div>
            <p className="text-xs text-slate-500">{r.rep ?? "No rep"} · appointment ended {when(r.completedAt)} · {r.cycle.reason}{r.cycle.cutoff && r.cycle.state === "rep_exclusive" ? ` · rep's window ends ${when(r.cycle.cutoff)}` : ""}</p>
            <p className="text-xs text-slate-600">{FU[r.cycle.followUp]}{r.cycle.callDue && r.cycle.followUp === "pending" ? ` (call by ${when(r.cycle.callDue)})` : ""}
              {r.carter ? ` · Carter day ${r.carter.day}${r.carter.nextCheckpoint ? `, next checkpoint day ${r.carter.nextCheckpoint}${r.carter.nextAllowed ? ` (first allowed time ${when(r.carter.nextAllowed)})` : ""}` : ", 90-day sequence over"}` : ""}</p>
          </li>
        ))}
      </ul>
      <p className="text-xs text-slate-500">Rules used: the rep has 72 hours from the appointment&apos;s end (no completion timestamp exists yet, so the booked end is used). Follow-up = a logged call tap by hour 48, plus a text afterwards if the call wasn&apos;t answered. A signed contract that still counts is a sale (the existing RyzeOS rule). Customer contact windows: weekdays 9 AM–7 PM, weekends 10 AM–4 PM, no federal holidays.</p>
    </div>
  );
}

function Stat({ label, value, sub }: { label: string; value: number; sub?: string }) {
  return <div className="rounded-2xl border border-slate-200 bg-white p-3"><p className="text-xs text-slate-500">{label}</p><p className="text-xl font-semibold text-slate-900">{value}</p>{sub && <p className="text-xs text-slate-500">{sub}</p>}</div>;
}

function Switch({ k, on, label, help, check }: { k: string; on: boolean; label: string; help: string; check?: string }) {
  return (
    <form action={switchAction} className="flex flex-wrap items-center gap-3 p-3">
      <input type="hidden" name="key" value={k} />
      <input type="hidden" name="value" value={on ? "0" : "1"} />
      <div className="min-w-0 flex-1 basis-56">
        <p className="text-sm font-medium text-slate-900">{label} <span className={on ? "text-emerald-700" : "text-slate-500"}>{on ? "On" : "Off"}</span></p>
        <p className="text-xs text-slate-500">{help}</p>
        {check && !on && <label className="mt-1 flex min-h-11 items-center gap-2 text-sm text-slate-700"><input type="checkbox" name="checked" className="size-5 shrink-0" />{check}</label>}
      </div>
      <button className={`min-h-11 rounded-lg px-4 text-sm font-medium ${on ? "border border-slate-300 bg-white" : "bg-violet-700 text-white"}`}>Turn {on ? "off" : "on"}</button>
    </form>
  );
}
