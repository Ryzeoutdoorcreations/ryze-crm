import Link from "next/link";
import { redirect } from "next/navigation";
import { getSession } from "@/lib/auth";
import { can } from "@/lib/permissions";
import { db } from "@/lib/db";
import { saveCarryoverAction } from "./actions";

const input = "rounded-md border border-slate-300 px-2 py-1.5 text-base sm:text-sm w-full tabular-nums";
const MONTH = (d: Date) => d.toLocaleDateString("en-US", { timeZone: "America/Phoenix", month: "long", year: "numeric" });

/** Edit the sales carried over from the old commission app (David 2026-11-29: its close rates weren't accurate). */
export default async function CarryoverPage({ searchParams }: { searchParams: Promise<{ ok?: string; error?: string }> }) {
  const session = await getSession();
  if (!session) redirect("/login");
  if (!can(session.perms, "settings") && !can(session.perms, "sales_performance", "approve")) redirect("/leaderboard");
  const sp = await searchParams;
  const rows = await db.salesCarryover.findMany({ orderBy: [{ onBoard: "desc" }, { repName: "asc" }, { soldOn: "asc" }] });
  return (
    <div className="mx-auto max-w-4xl space-y-4">
      <Link href="/leaderboard?period=all" className="text-sm text-violet-700 hover:underline">← Leaderboard</Link>
      <h1 className="text-2xl font-bold text-slate-900">Sales from the old app</h1>
      <p className="text-sm text-slate-600">These numbers came over from the old commission app. Fix any of them here. Close rate = deals ÷ appointments sat, so change <b>Appointments sat</b> to fix a close rate. &quot;Before November&quot; counts only in All time and This year; November counts in This month too.</p>
      {sp.ok && <p className="rounded-md bg-green-50 border border-green-200 px-4 py-2 text-sm text-green-900">{sp.ok}</p>}
      {sp.error && <p className="rounded-md bg-red-50 border border-red-200 px-4 py-2 text-sm text-red-800">{sp.error}</p>}
      <form action={saveCarryoverAction} className="space-y-3">
        {rows.map((r) => {
          const rate = r.sits ? Math.round((r.sales / r.sits) * 1000) / 10 : null;
          const before = r.soldOn < new Date("2026-11-01T07:00:00Z");
          return (
            <div key={r.id} className="rounded-xl border border-slate-200 bg-white p-4">
              <div className="mb-2 flex flex-wrap items-baseline gap-x-2">
                <span className="font-semibold text-slate-900">{r.repName}</span>
                <span className="text-sm text-slate-500">{before ? "Before November 2026" : MONTH(r.soldOn)}{r.onBoard ? "" : " · company revenue only (not on the board)"}</span>
                <span className="ml-auto text-sm text-slate-600">Close rate now: <b>{rate === null ? "—" : `${rate}%`}</b></span>
              </div>
              <div className="grid grid-cols-3 gap-2">
                <label className="text-xs text-slate-600">Revenue $<input name={`revenue:${r.id}`} inputMode="decimal" defaultValue={Number(r.revenue).toFixed(2)} className={input} /></label>
                <label className="text-xs text-slate-600">Deals sold<input name={`sales:${r.id}`} inputMode="numeric" defaultValue={r.sales} className={input} /></label>
                <label className="text-xs text-slate-600">Appointments sat<input name={`sits:${r.id}`} inputMode="numeric" defaultValue={r.sits} className={input} disabled={!r.onBoard} /></label>
              </div>
            </div>);
        })}
        <button className="w-full rounded-md bg-violet-700 px-4 py-3 font-medium text-white sm:w-auto">Save all</button>
      </form>
    </div>
  );
}
