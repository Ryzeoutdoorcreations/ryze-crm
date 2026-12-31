import type { ReactNode } from "react";
import Link from "next/link";
import { usd } from "@/lib/format";
import { azDay, trueUpPayday } from "@/lib/payday";
import type { RepRow } from "@/lib/payouts";
import type { LockedMonth, MonthCount, TierConfig } from "@/lib/commission-months";
import { addMonths, monthLabel, rateForMonth, ratioPct } from "@/lib/commission-tiers";
import { finalizeTrueUpsAction, recheckMonthAction } from "./actions";

export type RepMonth = { month: string; rep: { id: string; name: string }; lock: LockedMonth | null; count: MonthCount; rows: RepRow[] };

/** Where one job's true-up stands, in plain words. */
export function trueUpText(r: RepRow, cfg: Pick<TierConfig, "base">): string {
  const t = r.trueUp!, base = t.baseRate ?? cfg.base;
  if (t.state === "paid") return `True-up paid (+${t.diffPct}%)`;
  if (t.state === "finalized") return `True-up finalized (+${t.diffPct}%)`;
  if (t.state === "owed") return `${r.ratePct}% ${r.payout?.paidAt ? "paid" : "finalized"}, true-up owed (+${t.diffPct}%)`;
  if (r.forfeited) return "Rep left before this job was complete and paid in full, so no commission";
  if (t.state === "included") return `Not paid yet. Pays the full ${r.ratePct}% in one payment once it's complete and paid in full`;
  if (t.state === "pending") {
    if (!r.soldMonth) return "Counts as sold when the deposit comes in";
    return r.payout ? `${r.ratePct}% ${r.payout.paidAt ? "paid" : "finalized"}. True-up decided when ${monthLabel(r.soldMonth, false)} ends` : r.waiting ? `Pays ${base}% if it's complete and paid in full before ${monthLabel(r.soldMonth, false)} ends` : `Pays ${base}% now. True-up decided when ${monthLabel(r.soldMonth, false)} ends`;
  }
  if (r.payout) return r.ratePct > base ? `Finalized at the full ${r.ratePct}%, nothing more owed` : `${r.ratePct}% ${r.payout.paidAt ? "paid" : "finalized"}, no true-up earned`;
  return `Pays ${r.ratePct}%, no true-up earned`;
}

/** Payouts › True-ups: each month's closing ratio per rep, and what every job sold that month still gets. */
export function TrueUps({ months, cfg, payday, canEdit, canRecheck, paidBox }: { months: { month: string; reps: RepMonth[] }[]; cfg: TierConfig; payday: Date; canEdit: boolean; canRecheck: boolean; paidBox: (p: NonNullable<RepRow["payout"]>) => ReactNode }) {
  if (!months.length) return <Note>Tiered commission starts with jobs sold in {monthLabel(cfg.from)}. Nothing to show before then.</Note>;
  return (
    <div className="space-y-6">
      {months.map(({ month, reps }) => (
        <section key={month} className="space-y-3">
          <h2 className="px-1 text-lg font-semibold text-slate-900">Sold in {monthLabel(month)}</h2>
          {!reps.length && <Note>No rep has a signed addendum on file for this month. Add the dates under Commission rules below.</Note>}
          {reps.map((m) => <RepCard key={m.rep.id} m={m} cfg={cfg} payday={payday} canEdit={canEdit} canRecheck={canRecheck} paidBox={paidBox} />)}
        </section>))}
    </div>
  );
}

const Note = ({ children }: { children: ReactNode }) => <p className="rounded-xl border border-slate-200 bg-white px-4 py-6 text-center text-sm text-slate-500">{children}</p>;

function RepCard({ m, cfg, payday, canEdit, canRecheck, paidBox }: { m: RepMonth; cfg: TierConfig; payday: Date; canEdit: boolean; canRecheck: boolean; paidBox: (p: NonNullable<RepRow["payout"]>) => ReactNode }) {
  const { lock, rows, rep, month } = m, n = lock ?? m.count;
  const rate = lock?.ratePct ?? rateForMonth(n.sales, n.sits, cfg.base, cfg.tiers), base = lock?.baseRate ?? cfg.base;
  const owed = rows.filter((r) => r.trueUp!.state === "owed"), sum = (list: RepRow[]) => list.reduce((s, r) => s + r.trueUp!.amount, 0);
  const later = owed.filter((r) => trueUpPayday(payday, r.payout) > payday);
  const done = rows.filter((r) => r.trueUp!.payout);
  const waiting = rows.filter((r) => !r.payout && !r.cancelled && !r.forfeited);
  const stat = (label: string, value: string, sub?: string) => <div><p className="text-xs text-slate-500">{label}</p><p className="font-medium tabular-nums text-slate-900">{value}</p>{sub && <p className="text-xs text-slate-500">{sub}</p>}</div>;
  return (
    <div className="space-y-3 rounded-xl border border-slate-200 bg-white px-4 py-3">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
        <h3 className="font-semibold text-slate-900">{rep.name}</h3>
        <span className={`rounded px-2 py-0.5 text-xs font-medium ${lock ? "bg-green-100 text-green-800" : "bg-amber-100 text-amber-900"}`}>{lock ? `Final: ${rate}%` : `On track for ${rate}%`}</span>
        {rows.some((r) => r.left) && <span className="rounded bg-rose-100 px-2 py-0.5 text-xs font-medium text-rose-800">No longer with Ryze</span>}
        <span className="text-sm text-slate-600">{n.sales} sold of {n.sits} appointment{n.sits === 1 ? "" : "s"} = <b>{ratioPct(n.sales, n.sits)}%</b></span>
        {lock && canRecheck && <form action={recheckMonthAction} className="ml-auto"><input type="hidden" name="userId" value={rep.id} /><input type="hidden" name="month" value={month} />
          <button className="min-h-9 rounded border border-slate-300 px-2.5 py-1 text-xs text-slate-700">Count again</button></form>}
      </div>
      <div className="grid grid-cols-2 gap-3 text-sm sm:grid-cols-4">
        {stat("Jobs sold", usd(rows.reduce((s, r) => s + r.total, 0)), `${rows.length} job${rows.length === 1 ? "" : "s"}`)}
        {stat("Commission finalized", usd(rows.reduce((s, r) => s + (r.payout ? Number(r.payout.amount) : 0), 0), 2))}
        {stat("True-up owed", usd(sum(owed), 2), lock ? undefined : `Known when ${monthLabel(month, false)} ends`)}
        {stat("Not finalized yet", `${waiting.length} job${waiting.length === 1 ? "" : "s"}`, waiting.length && lock ? `Each pays ${rate}%${rate > base ? ", true-up included" : ""}` : undefined)}
      </div>
      {rows.length > 0 && <ul className="divide-y divide-slate-100 border-t border-slate-100 text-sm">{rows.map((r) => (
        <li key={r.job.id} className="space-y-2 py-2">
          <div className="flex flex-wrap items-baseline gap-x-3 gap-y-0.5">
            <Link href={`/jobs/${r.job.id}`} className="font-medium text-violet-700 hover:underline">Job #{r.job.number} · {r.job.customer}</Link>
            <span className="tabular-nums text-slate-500">{usd(r.total)}</span>
            {r.trueUp!.amount > 0 && <span className="ml-auto font-semibold tabular-nums">+{usd(r.trueUp!.amount, 2)}</span>}
            <span className="w-full text-slate-600">{r.cancelled && !r.payout ? "Job cancelled, nothing owed" : trueUpText(r, cfg)}{r.trueUp!.carried > 0 ? `. ${usd(r.trueUp!.carried, 2)} in deductions the first commission didn't cover came off` : ""}</span>
          </div>
          {r.trueUp!.payout && paidBox(r.trueUp!.payout)}
        </li>))}</ul>}
      {owed.length > 0 && canEdit && (
        <form action={finalizeTrueUpsAction} className="flex flex-wrap items-end gap-3 rounded-lg bg-violet-50 px-3 py-3">
          <input type="hidden" name="userId" value={rep.id} /><input type="hidden" name="month" value={month} />
          <label className="text-xs text-slate-600">Payday (next payday; change if needed)<input type="date" name="payDate" required defaultValue={azDay(payday)} className="block rounded-md border border-slate-300 bg-white px-3 py-2 text-base sm:text-sm" /></label>
          <button className="min-h-11 rounded-md bg-violet-700 px-4 py-2.5 text-sm font-medium text-white">Finalize {owed.length === 1 ? "true-up" : `${owed.length} true-ups`} · {usd(sum(owed), 2)}</button>
          {later.length > 0 && <p className="w-full text-xs text-slate-600">{later.map((r) => `Job #${r.job.number}`).join(", ")}: the first commission is on a later payday, so the true-up goes out with it.</p>}
        </form>)}
      {!owed.length && done.length > 0 && <p className="text-xs text-slate-500">All true-ups owed so far for {monthLabel(month, false)} are finalized.</p>}
      {!lock && rate > base && <p className="text-xs text-slate-500">If {monthLabel(month, false)} ended now, every job sold in it would earn {rate}% instead of {base}%. It locks on {monthLabel(addMonths(month, 1), false)} 1.</p>}
    </div>
  );
}
