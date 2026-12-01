import Link from "next/link";
import type { Metadata } from "next";
import { requireAccess } from "@/lib/auth";
import { usd } from "@/lib/format";
import { azMonth, monthLabel, spendGrid } from "@/lib/reports";
import { saveSpendAction } from "./actions";

export const metadata: Metadata = { title: "Ad spend" };

const shift = (ym: string, n: number) => { const [y, m] = ym.split("-").map(Number); const d = new Date(Date.UTC(y, m - 1 + n, 1)); return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}`; };

/** The office types what Ryze spent on each lead source each month; the Lead sources report uses it for cost per lead and ROI. */
export default async function SpendPage({ searchParams }: { searchParams: Promise<{ month?: string; ok?: string; error?: string }> }) {
  await requireAccess("reports", "edit");
  const sp = await searchParams;
  const month = sp.month && /^\d{4}-(0[1-9]|1[0-2])$/.test(sp.month) ? sp.month : azMonth(new Date());
  const last12 = Array.from({ length: 12 }, (_, i) => shift(month, -i));
  const { sources, spend } = await spendGrid(last12);
  const of = (id: string, m: string) => spend.find((x) => x.leadSourceId === id && x.month === m);
  return (
    <div className="mx-auto max-w-3xl space-y-5">
      <div>
        <Link href="/reports?tab=sources" className="text-sm text-violet-700">← Lead sources report</Link>
        <h1 className="text-2xl font-bold text-slate-900">Ad spend</h1>
        <p className="text-sm text-slate-500">Type what Ryze spent on each lead source for the month (ads, lead fees, sponsorships). Leave a box empty if there was no spend. Event booth fees entered on the Events page are added to Events on their own, so don&apos;t type those here.</p>
      </div>
      {sp.ok && <p className="rounded-md border border-green-200 bg-green-50 px-4 py-2 text-sm text-green-900">{sp.ok}</p>}
      {sp.error && <p className="rounded-md border border-red-200 bg-red-50 px-4 py-2 text-sm text-red-800">{sp.error}</p>}

      <div className="flex items-center justify-between gap-2 rounded-xl bg-white p-2 ring-1 ring-slate-200">
        <Link href={`?month=${shift(month, -1)}`} className="rounded-lg px-3 py-2 text-slate-700 hover:bg-slate-50">‹ {monthLabel(shift(month, -1))}</Link>
        <p className="text-lg font-semibold text-slate-900">{monthLabel(month)}</p>
        <Link href={`?month=${shift(month, 1)}`} className="rounded-lg px-3 py-2 text-slate-700 hover:bg-slate-50">{monthLabel(shift(month, 1))} ›</Link>
      </div>

      <form action={saveSpendAction} className="space-y-3">
        <input type="hidden" name="month" value={month} />
        <div className="divide-y divide-slate-100 rounded-xl bg-white ring-1 ring-slate-200">
          {sources.map((s) => {
            const row = of(s.id, month);
            return (
              <div key={s.id} className="grid gap-2 p-3 sm:grid-cols-[10rem_9rem_1fr] sm:items-center">
                <p className="font-medium text-slate-900">{s.name}</p>
                <label className="flex items-center rounded-md border border-slate-300 px-2"><span className="text-slate-400">$</span>
                  <input name={`amount:${s.id}`} inputMode="decimal" defaultValue={row ? Number(row.amount).toFixed(2) : ""} placeholder="0.00" className="w-full px-1 py-2 text-right tabular-nums focus:outline-none" aria-label={`${s.name} spend`} /></label>
                <input name={`note:${s.id}`} defaultValue={row?.note ?? ""} placeholder="Note (optional)" className="rounded-md border border-slate-300 px-2 py-2 text-sm" aria-label={`${s.name} note`} />
              </div>);
          })}
        </div>
        <button className="w-full rounded-lg bg-violet-700 px-4 py-3 font-medium text-white sm:w-auto">Save {monthLabel(month)}</button>
      </form>

      <section className="space-y-2">
        <h2 className="text-lg font-semibold text-slate-900">Last 12 months</h2>
        <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white">
          <table className="w-full text-sm">
            <thead className="bg-slate-50 text-slate-500"><tr><th className="sticky left-0 bg-slate-50 px-3 py-2 text-left font-medium">Month</th>
              {sources.map((s) => <th key={s.id} className="whitespace-nowrap px-3 py-2 text-right font-medium">{s.name}</th>)}<th className="px-3 py-2 text-right font-medium">Total</th></tr></thead>
            <tbody>{last12.map((m) => (
              <tr key={m} className={`border-t border-slate-100 ${m === month ? "bg-violet-50" : ""}`}>
                <td className={`sticky left-0 whitespace-nowrap px-3 py-2 ${m === month ? "bg-violet-50" : "bg-white"}`}><Link href={`?month=${m}`} className="text-violet-700 underline">{monthLabel(m)}</Link></td>
                {sources.map((s) => { const r = of(s.id, m); return <td key={s.id} className="px-3 py-2 text-right tabular-nums">{r ? usd(r.amount) : "—"}</td>; })}
                <td className="px-3 py-2 text-right font-semibold tabular-nums">{usd(spend.filter((x) => x.month === m).reduce((a, x) => a + Number(x.amount), 0))}</td>
              </tr>))}</tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
