import Link from "next/link";
import { requireCommandCenter } from "@/lib/command-center/access";
import { carterShadow, SHADOW_DAYS } from "@/lib/carter/shadow";
import { CARTER_ALERTS, CARTER_CAP, type CycleState } from "@/lib/carter/cycle";

export const dynamic = "force-dynamic";

const AZ = "America/Phoenix";
const usd = (n: number) => new Intl.NumberFormat("en-US", { style: "currency", currency: "USD", maximumFractionDigits: 0 }).format(n);
const when = (d: Date) => d.toLocaleString("en-US", { timeZone: AZ, weekday: "short", month: "short", day: "numeric", hour: "numeric", minute: "2-digit" });
const STATE: Record<CycleState, { label: string; cls: string }> = {
  rep_exclusive: { label: "Rep's window", cls: "bg-sky-100 text-sky-800" },
  would_transfer: { label: "Would be Carter's", cls: "bg-violet-100 text-violet-800" },
  protected: { label: "Protected (pending)", cls: "bg-emerald-50 text-emerald-800" },
  sold: { label: "Sold", cls: "bg-emerald-100 text-emerald-800" },
  closed: { label: "Closed", cls: "bg-slate-100 text-slate-600" },
  future: { label: "Future opportunity", cls: "bg-amber-50 text-amber-800" },
  hold: { label: "Hold for review", cls: "bg-red-100 text-red-800" },
};
const FU = { compliant: "✅ Followed up", missed: "❌ Missed follow-up", pending: "⏳ Follow-up due", unknown: "? Unknown" } as const;

/**
 * Carter shadow board (shared rules v1.0, David 2026-12-20). Owner only. Shows what the 72-hour rule would do with every
 * unsold sales appointment. Shadow mode: no ownership change, no texts or calls, no payouts.
 */
export default async function CarterPage({ searchParams }: { searchParams: Promise<{ show?: string }> }) {
  await requireCommandCenter();
  const sp = await searchParams;
  const { rows, summary } = await carterShadow();
  const filter = (sp.show ?? "open") as "open" | "all";
  const list = filter === "all" ? rows : rows.filter((r) => ["rep_exclusive", "would_transfer", "protected", "hold"].includes(r.cycle.state));

  return (
    <div className="mx-auto min-w-0 max-w-5xl space-y-4">
      <header className="space-y-1">
        <Link href="/command-center" className="text-sm text-violet-700">‹ AI Command Center</Link>
        <h1 className="text-2xl font-bold text-slate-900">Carter · Sales recovery <span className="ml-1 rounded-full bg-slate-100 px-2 py-0.5 align-middle text-xs font-medium text-slate-600">Shadow mode</span></h1>
        <p className="text-sm text-slate-600">What the 72-hour handoff rule would do with every unsold sales appointment in the last {SHADOW_DAYS} days.</p>
        <p className="rounded-lg bg-amber-50 px-3 py-2 text-xs text-amber-900">Carter does not text, call, email or take over any deal yet, and reps keep ownership. Outbound customer contact stays off until you authorize it (consent, AI disclosure and opt-out wording first). Budget when live: {usd(CARTER_CAP)}/month, alerts at {CARTER_ALERTS.map((a) => usd(a)).join(", ")}.</p>
      </header>

      <section className="grid gap-3 sm:grid-cols-3 lg:grid-cols-6">
        <Stat label="Inside rep's 72 h" value={summary.repExclusive} />
        <Stat label="Would be Carter's" value={summary.wouldTransfer} sub={usd(summary.wouldTransferValue)} />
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
