import { redirect } from "next/navigation";
import { requireAccess } from "@/lib/auth";
import { canSeeMyCommissions } from "@/lib/nav";
import { date, usd } from "@/lib/format";
import { repRows, type RepRow } from "@/lib/payouts";

export const dynamic = "force-dynamic";

/**
 * A rep's own commissions (David, 2026-12-02): every signed job they sold, what it should pay, deductions,
 * what's holding it up, and what the project manager finalized. Read-only; the PM still finalizes on /payouts.
 */
export default async function MyCommissionsPage() {
  const session = await requireAccess("sales_performance");
  if (!canSeeMyCommissions(session.perms)) redirect("/payouts");
  const rows = await repRows(undefined, session.user.id);
  const yearStart = new Date(`${new Date().toLocaleDateString("en-CA", { timeZone: "America/Phoenix" }).slice(0, 4)}-01-01T00:00:00-07:00`);
  const paid = rows.filter((r) => r.status === "paid");
  const open = rows.filter((r) => r.status !== "paid");
  const paidYear = paid.filter((r) => r.payout!.createdAt >= yearStart).reduce((s, r) => s + Number(r.payout!.amount), 0);
  const coming = open.reduce((s, r) => s + Math.max(0, r.commission - r.dedTotal), 0);
  const ratePct = rows[0]?.ratePct;

  const Row = ({ r }: { r: RepRow }) => (
    <li className="rounded-xl border border-slate-200 bg-white p-4 space-y-2 dark:bg-slate-900 dark:border-slate-700">
      <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
        <span className="font-semibold text-slate-900 dark:text-slate-100">{r.job.customer}</span>
        <span className="text-sm text-slate-500">Job #{r.job.number} · {usd(r.total)} contract{r.coCount > 0 ? ` (incl. ${usd(r.coTotal)} in change orders)` : ""}</span>
        <span className="ml-auto text-lg font-semibold tabular-nums text-slate-900 dark:text-slate-100">
          {r.payout ? usd(r.payout.amount, 2) : usd(Math.max(0, r.commission - r.dedTotal), 2)}</span>
      </div>
      <p className={`text-sm ${r.status === "paid" ? "text-green-700" : r.status === "ready" ? "text-violet-700" : "text-amber-700"}`}>
        {r.status === "paid" ? `Finalized ${date(r.payout!.createdAt)}${r.payout!.note ? ` · ${r.payout!.note}` : ""}`
          : r.status === "ready" ? "Job complete and paid. Your project manager is finalizing it."
          : `Waiting: ${r.waiting}`}</p>
      <p className="text-xs text-slate-500">{r.ratePct}% of {usd(r.total)} = {usd(r.commission, 2)}{r.dedTotal ? `, minus ${usd(r.dedTotal, 2)} in deductions` : ""}
        {r.payout && Number(r.payout.amount) < r.commission - r.dedTotal - 0.01 ? ". Other adjustments were made at finalizing; ask your project manager for details." : ""}</p>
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
        <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">You earn {ratePct ?? 10}% of each contract you sell. It&apos;s paid once the job is complete and the customer has paid in full. Your project manager finalizes each one.</p>
      </div>
      <div className="grid grid-cols-2 gap-3">
        <div className="rounded-xl border border-slate-200 bg-white p-4 dark:bg-slate-900 dark:border-slate-700"><p className="text-sm text-slate-500">Coming up</p>
          <p className="text-2xl font-bold tabular-nums text-slate-900 dark:text-slate-100">{usd(coming)}</p><p className="text-xs text-slate-500">{open.length} job{open.length === 1 ? "" : "s"} not finalized yet</p></div>
        <div className="rounded-xl border border-slate-200 bg-white p-4 dark:bg-slate-900 dark:border-slate-700"><p className="text-sm text-slate-500">Finalized this year</p>
          <p className="text-2xl font-bold tabular-nums text-green-700">{usd(paidYear)}</p><p className="text-xs text-slate-500">{paid.length} job{paid.length === 1 ? "" : "s"} all time</p></div>
      </div>
      {open.length > 0 && <section className="space-y-2"><h2 className="font-semibold text-slate-800 dark:text-slate-200">Not finalized yet</h2><ul className="space-y-2">{open.map((r) => <Row key={r.job.id} r={r} />)}</ul></section>}
      {paid.length > 0 && <section className="space-y-2"><h2 className="font-semibold text-slate-800 dark:text-slate-200">Finalized</h2><ul className="space-y-2">{paid.map((r) => <Row key={r.job.id} r={r} />)}</ul></section>}
      {!rows.length && <p className="rounded-xl border border-dashed border-slate-300 py-10 text-center text-slate-500">No signed jobs yet. Once a customer signs, the job shows up here.</p>}
    </div>
  );
}
