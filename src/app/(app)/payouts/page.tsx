import Link from "next/link";
import { requireAccess } from "@/lib/auth";
import { can } from "@/lib/permissions";
import { db } from "@/lib/db";
import { date, usd } from "@/lib/format";
import { getSetting } from "@/lib/settings";
import { repRows, subRows } from "@/lib/payouts";
import { parsePlans } from "@/lib/goodleap-plans";
import { RepFinalizeForm, SubFinalizeForm } from "@/components/payout-forms";
import { reopenPayoutAction, saveCommissionRulesAction } from "./actions";

const SHOW = { ready: "Ready to pay", waiting: "Waiting", paid: "Finalized" } as const;
type Show = keyof typeof SHOW;

export default async function PayoutsPage({ searchParams }: { searchParams: Promise<{ tab?: string; show?: string; ok?: string; error?: string }> }) {
  const session = await requireAccess("commissions");
  const sp = await searchParams;
  const tab = sp.tab === "sub" ? "sub" : "rep";
  const show: Show = sp.show === "waiting" || sp.show === "paid" ? sp.show : "ready";
  const canEdit = can(session.perms, "commissions", "edit");
  const [reps, subs, sheets, ratePct, capPct, feeText] = await Promise.all([repRows(), subRows(), db.rateSheet.count({ where: { rates: { some: {} } } }),
    getSetting("commissions.ratePercent"), getSetting("commissions.maxConcessionPercent"), getSetting("goodleap.dealerFees")]);
  const plans = parsePlans(feeText);
  const rows = tab === "rep" ? reps : subs;
  const counts = Object.fromEntries((Object.keys(SHOW) as Show[]).map((k) => [k, rows.filter((r) => r.status === k).length])) as Record<Show, number>;
  const href = (t: string, s: string) => `/payouts?tab=${t}&show=${s}`;
  const finalizedBy = new Map((await db.user.findMany({ where: { id: { in: rows.map((r) => r.payout?.finalizedById).filter(Boolean) as string[] } }, select: { id: true, name: true } })).map((u) => [u.id, u.name]));
  const Paid = ({ p }: { p: NonNullable<(typeof rows)[number]["payout"]> }) => (
    <div className="flex flex-wrap items-center gap-3 rounded-md bg-green-50 px-3 py-2 text-sm text-green-900">
      <span>Finalized {usd(p.amount, 2)} on {date(p.createdAt)}{p.finalizedById ? ` by ${finalizedBy.get(p.finalizedById) ?? "someone"}` : ""}{p.note ? ` · ${p.note}` : ""}</span>
      {canEdit && <form action={reopenPayoutAction} className="ml-auto"><input type="hidden" name="id" value={p.id} />
        <button className="rounded border border-green-300 bg-white px-2.5 py-1 text-xs text-green-900">Reopen</button></form>}
    </div>
  );
  const Deds = ({ list }: { list: { id: string; reason: string; item: string | null; amount: number }[] }) => list.length ? (
    <ul className="space-y-1 text-sm">{list.map((d) => (
      <li key={d.id} className="flex justify-between gap-3 rounded bg-rose-50 px-2 py-1"><span>{d.item ? `${d.item}: ` : ""}{d.reason}</span><span className="tabular-nums text-rose-800">−{usd(d.amount, 2)}</span></li>))}</ul>
  ) : <p className="text-xs text-slate-500">No deductions logged on this job.</p>;

  return (
    <div className="space-y-4 max-w-4xl">
      <h1 className="text-2xl font-bold text-slate-900">Commissions &amp; sub pay</h1>
      <p className="text-sm text-slate-600">Check each job, then tap Finalize. Deductions come from the <b>Deductions</b> card on each job page. Reps get {ratePct}% of the contract total once the job is complete and paid in full; discount plus GoodLeap fee can&apos;t pass {capPct}%.</p>
      {sp.ok && <p className="rounded-md bg-green-50 border border-green-200 px-4 py-2 text-sm text-green-900">{sp.ok}</p>}
      {sp.error && <p className="rounded-md bg-red-50 border border-red-200 px-4 py-2 text-sm text-red-800">{sp.error}</p>}

      <div className="grid grid-cols-2 gap-2">
        {(["rep", "sub"] as const).map((t) => (
          <Link key={t} href={href(t, show)} className={`rounded-xl border px-4 py-3 text-center font-medium ${tab === t ? "border-violet-600 bg-violet-50 text-violet-900" : "border-slate-200 bg-white text-slate-700"}`}>
            {t === "rep" ? "Rep commissions" : "Sub pay"}
            <span className="block text-xs font-normal text-slate-500">{(t === "rep" ? reps : subs).filter((r) => r.status === "ready").length} ready</span>
          </Link>))}
      </div>
      <div className="flex gap-1 overflow-x-auto">
        {(Object.keys(SHOW) as Show[]).map((s) => (
          <Link key={s} href={href(tab, s)} className={`whitespace-nowrap rounded-full px-3 py-1.5 text-sm ${show === s ? "bg-slate-900 text-white" : "bg-white border border-slate-200 text-slate-700"}`}>{SHOW[s]} {counts[s]}</Link>))}
      </div>

      {tab === "sub" && !sheets && (
        <p className="rounded-md bg-amber-50 border border-amber-200 px-4 py-2 text-sm text-amber-900">The install rate sheets are empty, so expected sub pay shows $0. Fill them in on <Link href="/settings/crews/rates" className="underline">Settings → Crews → Install rates</Link>, and put each sub on a sheet.</p>
      )}

      <div className="space-y-3">
        {tab === "rep" && reps.filter((r) => r.status === show).map((r) => (
          <details key={r.job.id} className="rounded-xl border border-slate-200 bg-white" open={show === "ready" && counts.ready <= 3}>
            <summary className="flex cursor-pointer flex-wrap items-center gap-x-3 gap-y-1 px-4 py-3">
              <span className="font-medium text-slate-900">{r.rep.name}</span>
              <span className="text-sm text-slate-500">Job #{r.job.number} · {r.job.customer}</span>
              {r.overPct !== null && r.overPct > 0 && <span className="rounded bg-red-100 px-2 py-0.5 text-xs text-red-800">Over {r.maxPct}%</span>}
              {r.overPct === null && <span className="rounded bg-amber-100 px-2 py-0.5 text-xs text-amber-900">Check GoodLeap fee</span>}
              {r.dedTotal > 0 && <span className="rounded bg-rose-100 px-2 py-0.5 text-xs text-rose-800">−{usd(r.dedTotal, 2)}</span>}
              <span className="ml-auto font-semibold tabular-nums">{usd(r.payout ? Number(r.payout.amount) : r.commission - r.dedTotal, 2)}</span>
            </summary>
            <div className="space-y-3 border-t border-slate-100 px-4 py-3">
              <div className="grid grid-cols-2 gap-2 text-sm sm:grid-cols-4">
                <div><p className="text-xs text-slate-500">Contract total</p><p className="tabular-nums">{usd(r.total, 2)}</p>
                  {r.coCount > 0 && <p className="text-xs text-slate-500">incl. {r.coCount} change order{r.coCount === 1 ? "" : "s"} {usd(r.coTotal, 2)}</p>}</div>
                <div><p className="text-xs text-slate-500">Commission {r.ratePct}%</p><p className="tabular-nums">{usd(r.commission, 2)}</p></div>
                <div><p className="text-xs text-slate-500">Discount</p><p className="tabular-nums">{usd(r.discount, 2)} ({r.discountPct}%)</p></div>
                <div><p className="text-xs text-slate-500">Paid with</p><p>{r.paymentMethod === "financing" ? `${r.lender}${r.plan && r.lender === "GoodLeap" ? ` · ${r.plan}` : ""}${r.feePct !== null ? ` · fee ${r.feePct}%` : ""}` : "Card / check"}</p></div>
              </div>
              <Deds list={r.deductions} />
              {r.waiting && !r.payout && <p className="rounded-md bg-slate-50 px-3 py-2 text-sm text-slate-600">Waiting: {r.waiting}.</p>}
              {r.payout ? <Paid p={r.payout} /> : r.status === "ready" && canEdit && (
                <RepFinalizeForm jobId={r.job.id} commission={r.commission} dedTotal={r.dedTotal} discountPct={r.discountPct} maxPct={r.maxPct}
                  subtotal={r.subtotal} financed={r.paymentMethod === "financing"} feePct={r.feePct} plans={plans} defaultPlan={r.plan} />)}
              <Link href={`/jobs/${r.job.id}#deductions`} className="inline-block text-sm text-violet-700 hover:underline">Open job #{r.job.number}</Link>
            </div>
          </details>
        ))}

        {tab === "sub" && subs.filter((r) => r.status === show).map((r) => (
          <details key={`${r.job.id}-${r.crew.id}`} className="rounded-xl border border-slate-200 bg-white" open={show === "ready" && counts.ready <= 3}>
            <summary className="flex cursor-pointer flex-wrap items-center gap-x-3 gap-y-1 px-4 py-3">
              <span className="font-medium text-slate-900">{r.crew.name}</span>
              <span className="text-sm text-slate-500">Job #{r.job.number} · {r.job.customer}</span>
              {!r.crew.sheet && <span className="rounded bg-amber-100 px-2 py-0.5 text-xs text-amber-900">No rate sheet</span>}
              {r.dedTotal > 0 && <span className="rounded bg-rose-100 px-2 py-0.5 text-xs text-rose-800">−{usd(r.dedTotal, 2)}</span>}
              <span className="ml-auto font-semibold tabular-nums">{usd(r.payout ? Number(r.payout.amount) : r.expected - r.dedTotal, 2)}</span>
            </summary>
            <div className="space-y-3 border-t border-slate-100 px-4 py-3">
              <p className="text-xs text-slate-500">{r.crew.sheet ?? "Not on a rate sheet yet"}{r.job.completedAt ? ` · job completed ${date(r.job.completedAt)}` : " · job still in progress"}</p>
              {r.lines.length ? (
                <table className="w-full text-sm"><thead><tr className="text-left text-xs text-slate-500"><th className="font-normal">Line</th><th className="text-right font-normal">Qty</th><th className="text-right font-normal">Rate</th><th className="text-right font-normal">Expected</th></tr></thead>
                  <tbody>{r.lines.map((l) => (
                    <tr key={l.name} className="border-t border-slate-100"><td className="py-1 pr-2">{l.name}{l.service && <span className="block text-xs text-slate-500">{l.service}{l.outOfTown ? " · out of town" : ""}</span>}</td><td className="py-1 text-right tabular-nums">{l.quantity} {l.unit}</td>
                      <td className="py-1 text-right tabular-nums">{usd(l.rate ?? 0, 2)}</td><td className="py-1 text-right tabular-nums">{usd(l.expected, 2)}</td></tr>))}
                    <tr className="border-t border-slate-200 font-medium"><td colSpan={3} className="py-1">Rate sheet total</td><td className="py-1 text-right tabular-nums">{usd(r.expected, 2)}</td></tr></tbody></table>
              ) : <p className="text-sm text-slate-500">No line on this contract has a rate on {r.crew.sheet ?? "a rate sheet"} yet.</p>}
              {r.unpriced.length > 0 && <p className="text-xs text-slate-500">Not on their sheet (someone else&apos;s work, or add a rate): {r.unpriced.join(", ")}</p>}
              <Deds list={r.deductions} />
              {r.payout ? <Paid p={r.payout} /> : canEdit && <SubFinalizeForm jobId={r.job.id} crewId={r.crew.id} expected={r.expected} dedTotal={r.dedTotal} />}
              <Link href={`/jobs/${r.job.id}#deductions`} className="inline-block text-sm text-violet-700 hover:underline">Open job #{r.job.number}</Link>
            </div>
          </details>
        ))}
        {!rows.filter((r) => r.status === show).length && <p className="rounded-xl border border-slate-200 bg-white px-4 py-8 text-center text-sm text-slate-500">Nothing {SHOW[show].toLowerCase()} here.</p>}
      </div>

      {can(session.perms, "commissions", "approve") && (
        <details className="rounded-xl border border-slate-200 bg-white px-4 py-3 text-sm">
          <summary className="cursor-pointer font-medium text-slate-700">Commission rules</summary>
          <form action={saveCommissionRulesAction} className="mt-3 flex flex-wrap items-end gap-2">
            <label className="text-xs text-slate-600">Rep commission % of contract total<input name="ratePercent" inputMode="decimal" defaultValue={ratePct} className="block w-32 rounded-md border border-slate-300 px-3 py-2" /></label>
            <label className="text-xs text-slate-600">Max discount + GoodLeap fee %<input name="maxConcessionPercent" inputMode="decimal" defaultValue={capPct} className="block w-32 rounded-md border border-slate-300 px-3 py-2" /></label>
            <label className="block w-full text-xs text-slate-600">GoodLeap dealer fees, one plan per line: <i>Plan | fee %</i> (update when GoodLeap sends a new rate sheet)
              <textarea name="dealerFees" rows={6} defaultValue={feeText} className="mt-1 block w-full rounded-md border border-slate-300 px-3 py-2 font-mono text-xs" /></label>
            <button className="rounded-md bg-slate-900 px-4 py-2 font-medium text-white">Save</button>
          </form>
        </details>
      )}
    </div>
  );
}
