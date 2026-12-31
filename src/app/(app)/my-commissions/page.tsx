import { redirect } from "next/navigation";
import { requireAccess } from "@/lib/auth";
import { canSeeMyCommissions } from "@/lib/nav";
import { date, usd } from "@/lib/format";
import { repRows, type RepRow } from "@/lib/payouts";
import { addendumDates, lockedMonths, monthCounts, tierConfig } from "@/lib/commission-months";
import { monthLabel, monthOf, rateForMonth, ratioPct } from "@/lib/commission-tiers";
import { trueUpText } from "../payouts/true-ups";
import { getSetting } from "@/lib/settings";
import { nextPayday, paydayFor, paySchedule, scheduleText } from "@/lib/payday";

const dayLabel = (d: Date | string) => new Date(d).toLocaleDateString("en-US", { weekday: "short", month: "short", day: "numeric", timeZone: "America/Phoenix" });

export const dynamic = "force-dynamic";

/**
 * A rep's own commissions (David, 2026-12-02): every signed job they sold, what it should pay, deductions,
 * what's holding it up, what the project manager finalized, its payday (2026-12-09) and when it was paid. Read-only; the PM still finalizes on /payouts.
 */
export default async function MyCommissionsPage() {
  const session = await requireAccess("sales_performance");
  if (!canSeeMyCommissions(session.perms)) redirect("/payouts");
  const [rows, schedule, cfg, signed, locks, cutoffDays] = await Promise.all([repRows(undefined, session.user.id), paySchedule(), tierConfig(), addendumDates(), lockedMonths([session.user.id]), getSetting("commissions.cutoffDays")]);
  // On the signed addendum: this month so far, and the finished months their jobs were sold in.
  const thisMonth = monthOf(new Date()), mine = signed.get(session.user.id), onAddendum = !!mine;
  const tieredNow = onAddendum && thisMonth >= cfg.from;
  const count = tieredNow ? (await monthCounts([session.user.id], thisMonth)).get(session.user.id)! : null;
  const months = [...locks.values()].sort((a, b) => b.month.localeCompare(a.month)).slice(0, 6);
  const ups = rows.filter((r) => r.trueUp && r.trueUp.amount > 0), upSum = (state: string, ok: (r: RepRow) => boolean = () => true) => ups.filter((r) => r.trueUp!.state === state && ok(r)).reduce((s, r) => s + r.trueUp!.amount, 0);
  const yearStart = new Date(`${new Date().toLocaleDateString("en-CA", { timeZone: "America/Phoenix" }).slice(0, 4)}-01-01T00:00:00-07:00`);
  const paid = rows.filter((r) => r.status === "paid");
  const scheduled = rows.filter((r) => r.status === "finalized");
  const open = rows.filter((r) => r.status === "waiting" || r.status === "ready");
  const paidYear = paid.filter((r) => r.payout!.paidAt! >= yearStart).reduce((s, r) => s + Number(r.payout!.amount), 0) + upSum("paid", (r) => r.trueUp!.payout!.paidAt! >= yearStart);
  const coming = open.reduce((s, r) => s + Math.max(0, r.commission - r.dedTotal), 0) + upSum("owed");
  const scheduledTotal = scheduled.reduce((s, r) => s + Number(r.payout!.amount), 0) + upSum("finalized");
  const firstPay = [...scheduled.map((r) => r.payout!.payDate), ...ups.filter((r) => r.trueUp!.state === "finalized").map((r) => r.trueUp!.payout!.payDate)].filter(Boolean).sort((a, b) => +a! - +b!)[0] ?? null;

  const Row = ({ r }: { r: RepRow }) => (
    <li className="rounded-xl border border-slate-200 bg-white p-4 space-y-2 dark:bg-slate-900 dark:border-slate-700">
      <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
        <span className="font-semibold text-slate-900 dark:text-slate-100">{r.job.customer}</span>
        <span className="text-sm text-slate-500">Job #{r.job.number} · {usd(r.total)} contract{r.coCount > 0 ? ` (incl. ${usd(r.coTotal)} in change orders)` : ""}</span>
        <span className="ml-auto text-lg font-semibold tabular-nums text-slate-900 dark:text-slate-100">
          {r.payout ? usd(r.payout.amount, 2) : usd(Math.max(0, r.commission - r.dedTotal), 2)}</span>
      </div>
      <p className={`text-sm ${r.status === "paid" ? "text-green-700" : r.status === "finalized" || r.status === "ready" ? "text-violet-700" : "text-amber-700"}`}>
        {r.status === "paid" ? `✅ Paid ${dayLabel(r.payout!.paidAt!)} by ${r.payout!.paidMethod?.toLowerCase() ?? "—"}${r.payout!.paidRef ? ` #${r.payout!.paidRef.replace(/^#/, "")}` : ""}`
          : r.status === "finalized" ? `Finalized ${date(r.payout!.createdAt)}. You get paid ${r.payout!.payDate ? dayLabel(r.payout!.payDate) : "on the next payday"}.${r.payout!.note ? ` · ${r.payout!.note}` : ""}`
          : r.status === "ready" ? `Job complete and paid. Your project manager is finalizing it, then it goes out on payday (${dayLabel(paydayFor(schedule, cutoffDays, r.earnedAt))} at the earliest).`
          : `Waiting: ${r.waiting}`}</p>
      <p className="text-xs text-slate-500">{r.ratePct}% of {usd(r.total)} = {usd(r.commission, 2)}{r.dedTotal ? `, minus ${usd(r.dedTotal, 2)} in deductions` : ""}
        {r.payout && Number(r.payout.amount) < r.commission - r.dedTotal - 0.01 ? ". Other adjustments were made at finalizing; ask your project manager for details." : ""}</p>
      {r.trueUp && (r.soldMonth
        ? <p className="flex flex-wrap justify-between gap-x-3 rounded bg-violet-50 px-2 py-1 text-sm text-violet-950 dark:bg-violet-950/40 dark:text-violet-100"><span>Sold in {monthLabel(r.soldMonth, false)}: {trueUpText(r, cfg)}
          {r.trueUp.payout ? ` · ${r.trueUp.payout.paidAt ? `paid ${dayLabel(r.trueUp.payout.paidAt)}` : r.trueUp.payout.payDate ? `payday ${dayLabel(r.trueUp.payout.payDate)}` : ""}` : ""}</span>
          {r.trueUp.amount > 0 && <span className="font-medium tabular-nums">+{usd(r.trueUp.amount, 2)}</span>}</p>
        : <p className="text-xs text-slate-500">{trueUpText(r, cfg)}</p>)}
      {r.deductions.length > 0 && (
        <ul className="space-y-1 text-sm">{r.deductions.map((d) => (
          <li key={d.id} className="flex justify-between gap-3 rounded bg-rose-50 px-2 py-1 dark:bg-rose-950/40"><span>{d.item ? `${d.item}: ` : ""}{d.reason}</span>
            <span className="tabular-nums text-rose-800 dark:text-rose-300">−{usd(d.amount, 2)}</span></li>))}</ul>)}
    </li>
  );

  return (
    <div className="max-w-3xl space-y-5">
      <div>
        <h1 className="text-2xl font-bold text-slate-900 dark:text-slate-100">My commissions</h1>
        <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">{onAddendum ? <>For jobs sold from {monthLabel(cfg.from)}, you earn {cfg.base}% of each contract. If your closing ratio for the month reaches {cfg.tiers.map((t) => `${t.from}% you earn ${t.rate}%`).join(", or ")}, on every job sold that month, even ones installed later. Earlier sales pay {cfg.flat}%.</> : <>You earn {cfg.flat}% of each contract you sell.</>} It&apos;s earned once the job is complete and the customer has paid in full. Your project manager then finalizes it, and it&apos;s paid on the next payday ({scheduleText(schedule)}).{cutoffDays > 0 && ` Jobs have to be complete and paid in full at least ${cutoffDays} days before payday to be on it.`}</p>
      </div>
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
        <div className="rounded-xl border border-slate-200 bg-white p-4 dark:bg-slate-900 dark:border-slate-700"><p className="text-sm text-slate-500">Coming up</p>
          <p className="text-2xl font-bold tabular-nums text-slate-900 dark:text-slate-100">{usd(coming)}</p><p className="text-xs text-slate-500">{open.length} job{open.length === 1 ? "" : "s"} not finalized yet</p></div>
        <div className="rounded-xl border border-slate-200 bg-white p-4 dark:bg-slate-900 dark:border-slate-700"><p className="text-sm text-slate-500">Next payday</p>
          <p className="text-2xl font-bold tabular-nums text-violet-700">{usd(scheduledTotal)}</p><p className="text-xs text-slate-500">{scheduled.length ? `${scheduled.length} finalized · ${dayLabel(firstPay ?? nextPayday(schedule))}` : "Nothing finalized yet"}</p></div>
        <div className="col-span-2 rounded-xl border border-slate-200 bg-white p-4 sm:col-span-1 dark:bg-slate-900 dark:border-slate-700"><p className="text-sm text-slate-500">Paid this year</p>
          <p className="text-2xl font-bold tabular-nums text-green-700">{usd(paidYear)}</p><p className="text-xs text-slate-500">{paid.length} job{paid.length === 1 ? "" : "s"} all time</p></div>
      </div>
      {(count || months.length > 0) && (
        <section className="space-y-2 rounded-xl border border-slate-200 bg-white p-4 text-sm dark:border-slate-700 dark:bg-slate-900">
          <h2 className="font-semibold text-slate-800 dark:text-slate-200">Your closing ratio</h2>
          <ul className="space-y-1.5">
            {count && <li className="flex flex-wrap justify-between gap-x-3"><span>{monthLabel(thisMonth, false)} so far: {count.sales} sold of {count.sits} = <b>{ratioPct(count.sales, count.sits)}%</b></span><span className="font-medium text-amber-700">On track for {rateForMonth(count.sales, count.sits, cfg.base, cfg.tiers)}%</span></li>}
            {months.map((m) => <li key={m.month} className="flex flex-wrap justify-between gap-x-3"><span>{monthLabel(m.month)}: {m.sales} sold of {m.sits} = <b>{ratioPct(m.sales, m.sits)}%</b></span><span className="font-medium text-green-700">Final: {m.ratePct}%</span></li>)}
          </ul>
          <p className="text-xs text-slate-500">Cancelled appointments and no-shows don&apos;t count. A sale counts in the month its deposit comes in.</p>
        </section>)}
      {scheduled.length > 0 && <section className="space-y-2"><h2 className="font-semibold text-slate-800 dark:text-slate-200">Finalized, getting paid</h2><ul className="space-y-2">{scheduled.map((r) => <Row key={r.job.id} r={r} />)}</ul></section>}
      {open.length > 0 && <section className="space-y-2"><h2 className="font-semibold text-slate-800 dark:text-slate-200">Not finalized yet</h2><ul className="space-y-2">{open.map((r) => <Row key={r.job.id} r={r} />)}</ul></section>}
      {paid.length > 0 && <section className="space-y-2"><h2 className="font-semibold text-slate-800 dark:text-slate-200">Paid</h2><ul className="space-y-2">{paid.map((r) => <Row key={r.job.id} r={r} />)}</ul></section>}
      {!rows.length && <p className="rounded-xl border border-dashed border-slate-300 py-10 text-center text-slate-500">No signed jobs yet. Once a customer signs, the job shows up here.</p>}
    </div>
  );
}
