import Link from "next/link";
import type { Metadata } from "next";
import { requireAccess } from "@/lib/auth";
import { companyTotals, leaderboard, PERIODS, type Period } from "@/lib/leaderboard";
import { usd } from "@/lib/format";
import { can } from "@/lib/permissions";

export const metadata: Metadata = { title: "Leaderboard" };
const MEDAL = ["🥇", "🥈", "🥉"];

export default async function Leaderboard({ searchParams }: { searchParams: Promise<{ period?: string }> }) {
  const session = await requireAccess("sales_performance");
  const sp = await searchParams;
  const period = (sp.period && sp.period in PERIODS ? sp.period : "month") as Period;
  const [rows, company] = await Promise.all([leaderboard(period), companyTotals(period)]);
  const team = rows.reduce((a, r) => ({ sits: a.sits + r.sits, sales: a.sales + r.sales, revenue: a.revenue + r.revenue }), { sits: 0, sales: 0, revenue: 0 });
  const top = rows.slice(0, 3).filter((r) => r.revenue > 0 || r.sales > 0);
  return (
    <div className="mx-auto max-w-4xl space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div><h1 className="text-2xl font-bold text-slate-900">🏆 Sales leaderboard</h1>
          <p className="text-sm text-slate-500">Sales reps ranked by revenue. Close rate = signed contracts ÷ appointments sat. Includes sales carried over from the old commission app (through Nov 29, 2026).{(can(session.perms, "settings") || can(session.perms, "sales_performance", "approve")) && <> <Link href="/leaderboard/carryover" className="text-violet-700 underline">Edit those numbers</Link></>}</p></div>
        <nav className="flex flex-wrap gap-1 rounded-xl bg-white p-1 ring-1 ring-slate-200">
          {Object.entries(PERIODS).map(([k, v]) => (
            <Link key={k} href={`?period=${k}`} className={`rounded-lg px-3 py-1.5 text-sm ${k === period ? "bg-violet-700 font-medium text-white" : "text-slate-600 hover:bg-slate-50"}`}>{v}</Link>))}
        </nav>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-4 rounded-2xl bg-slate-900 px-5 py-4 text-white">
        <div><p className="text-xs font-medium uppercase tracking-wide text-white/60">Company revenue · {PERIODS[period]}</p>
          <p className="text-3xl font-bold tabular-nums">{usd(company.revenue)}</p></div>
        <div className="flex gap-6 text-right text-sm">
          <div><p className="text-white/60">Sales</p><p className="text-lg font-semibold tabular-nums">{company.sales}</p></div>
          <div><p className="text-white/60">Avg sale</p><p className="text-lg font-semibold tabular-nums">{company.sales ? usd(company.avgSale) : "—"}</p></div>
        </div>
      </div>

      {top.length > 0 && (
        <div className="grid gap-3 sm:grid-cols-3">
          {top.map((r, i) => (
            <div key={r.id} className={`rounded-2xl p-5 text-center ${i === 0 ? "bg-gradient-to-br from-amber-100 to-amber-50 ring-2 ring-amber-300" : "bg-white ring-1 ring-slate-200"} ${r.id === session.user.id ? "outline outline-2 outline-violet-500" : ""}`}>
              <p className="text-4xl">{MEDAL[i]}</p>
              <p className="mt-1 text-lg font-semibold text-slate-900">{r.name}</p>
              <p className="text-2xl font-bold tabular-nums text-slate-900">{usd(r.revenue)}</p>
              <p className="text-sm text-slate-500">{r.sales} sale{r.sales === 1 ? "" : "s"} · {r.closeRate}% close rate</p>
            </div>))}
        </div>
      )}

      <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white">
        <table className="w-full text-sm">
          <thead className="bg-slate-50 text-left text-slate-500"><tr>
            <th className="px-4 py-2 font-medium">#</th><th className="px-4 py-2 font-medium">Rep</th>
            <th className="px-4 py-2 text-right font-medium">Revenue</th><th className="px-4 py-2 text-right font-medium">Close rate</th>
            <th className="px-4 py-2 text-right font-medium">Sales</th><th className="px-4 py-2 text-right font-medium">Sits</th><th className="px-4 py-2 text-right font-medium">Avg sale</th></tr></thead>
          <tbody>
            {rows.map((r, i) => (
              <tr key={r.id} className={`border-t border-slate-100 ${r.id === session.user.id ? "bg-violet-50 font-medium" : ""}`}>
                <td className="px-4 py-2.5 text-slate-500">{MEDAL[i] && (r.revenue > 0 || r.sales > 0) ? MEDAL[i] : i + 1}</td>
                <td className="px-4 py-2.5 text-slate-900">{r.name}{r.former && <span className="ml-2 rounded-full bg-slate-100 px-2 py-0.5 text-xs font-normal text-slate-600">Former rep</span>}{r.id === session.user.id && <span className="ml-2 text-xs text-violet-700">you</span>}</td>
                <td className="px-4 py-2.5 text-right tabular-nums font-semibold text-slate-900">{usd(r.revenue)}</td>
                <td className="px-4 py-2.5 text-right">
                  <span className="inline-flex items-center gap-2"><span className="hidden h-1.5 w-16 overflow-hidden rounded-full bg-slate-100 sm:block"><span className="block h-full rounded-full bg-violet-600" style={{ width: `${Math.min(r.closeRate, 100)}%` }} /></span>
                    <span className="tabular-nums">{r.closeRate}%</span></span></td>
                <td className="px-4 py-2.5 text-right tabular-nums">{r.sales}</td>
                <td className="px-4 py-2.5 text-right tabular-nums">{r.sits}</td>
                <td className="px-4 py-2.5 text-right tabular-nums text-slate-600">{r.sales ? usd(r.avgSale) : "—"}</td>
              </tr>))}
            {!rows.length && <tr><td colSpan={7} className="px-4 py-8 text-center text-slate-500">No sales reps yet. Users with the Sales Rep role show up here.</td></tr>}
          </tbody>
          {rows.length > 1 && <tfoot className="border-t-2 border-slate-200 bg-slate-50 text-slate-700"><tr>
            <td /><td className="px-4 py-2 font-medium">Sales reps</td><td className="px-4 py-2 text-right tabular-nums font-semibold">{usd(team.revenue)}</td>
            <td className="px-4 py-2 text-right tabular-nums">{team.sits ? Math.round((team.sales / team.sits) * 1000) / 10 : 0}%</td>
            <td className="px-4 py-2 text-right tabular-nums">{team.sales}</td><td className="px-4 py-2 text-right tabular-nums">{team.sits}</td>
            <td className="px-4 py-2 text-right tabular-nums">{team.sales ? usd(team.revenue / team.sales) : "—"}</td></tr></tfoot>}
        </table>
      </div>
      <p className="text-xs text-slate-500">Revenue is the total of contracts signed in the period on each rep&apos;s deals. Company revenue counts every signed contract, whoever owns the deal. A sale comes off every total if its contract is voided, its deal is moved to Cancelled or Closed Lost, or its project is moved to Cancelled. Sits are their sales appointments that weren&apos;t cancelled or a no-show. Former reps stay on the list for any period they sold or sat in.</p>
    </div>
  );
}
