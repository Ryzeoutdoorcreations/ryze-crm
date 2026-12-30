import Link from "next/link";
import { db } from "@/lib/db";
import { getSetting } from "@/lib/settings";
import { requireCommandCenter } from "@/lib/command-center/access";
import { addMonths, monthLabel, settableMonths, TARGETS } from "@/lib/command-center/core";
import { loadTargets } from "@/lib/command-center/targets";
import { saveTargetsAction } from "../actions";

export const dynamic = "force-dynamic";

/** Command Center › Targets (David 2026-12-18): the goals every verified number is judged against, month by month (2026-12-30). Owner only. */
export default async function Targets({ searchParams }: { searchParams: Promise<{ saved?: string; month?: string; closed?: string }> }) {
  await requireCommandCenter();
  const sp = await searchParams;
  const months = settableMonths();
  const month = months.includes(sp.month ?? "") ? sp.month! : months[0];
  const name = (m: string) => monthLabel(m).split(" ")[0];
  const [savedMonths, rows, reps, marginWarn] = await Promise.all([
    db.monthTarget.groupBy({ by: ["month"], where: { month: { in: months } } }),
    loadTargets(month),
    db.user.findMany({ where: { active: true, role: { key: "sales_rep" } }, select: { id: true, name: true }, orderBy: { name: "asc" } }),
    getSetting("quotes.minMarginPercent"),
  ]);
  const val = (key: string, userId = "") => rows.find((r) => r.key === key && r.userId === userId)?.value ?? "";
  const label = (s: string) => s.replace(/ this month$/, "");
  const unitWord = { usd: "$", pct: "%", count: "" } as const;
  const own = new Set(savedMonths.map((r) => r.month));
  const nextOwn = months.find((m) => m > month && own.has(m));
  const perRep = TARGETS.filter((t) => t.perRep);

  return (
    <div className="mx-auto max-w-3xl space-y-4">
      <Link href="/command-center" className="text-sm text-violet-700">‹ AI Command Center</Link>
      <h1 className="text-2xl font-bold text-slate-900">Targets</h1>
      <p className="text-sm text-slate-600">Every number on the Command Center is compared with these. Monthly goals are judged against where you should be by today. Leave a box blank for no target.</p>
      <nav aria-label="Month" className="flex flex-wrap gap-2">
        {months.map((m) => (
          <Link key={m} href={`/command-center/targets?month=${m}`} aria-current={m === month ? "page" : undefined}
            className={`rounded-full border px-4 py-2 text-sm font-medium ${m === month ? "border-violet-700 bg-violet-700 text-white" : "border-slate-300 bg-white text-slate-700"}`}>{monthLabel(m)}</Link>
        ))}
      </nav>
      {sp.closed && <p className="rounded-lg bg-amber-50 px-3 py-2 text-sm text-amber-900">That month is over, so nothing was saved. Pick a month and enter the targets again.</p>}
      {sp.saved && <p className="rounded-lg bg-emerald-50 px-3 py-2 text-sm text-emerald-800">Saved for {monthLabel(month)}.</p>}
      <p className="rounded-lg bg-slate-50 px-3 py-2 text-sm text-slate-700">
        {!own.has(month) && month !== months[0] ? `${name(month)} isn't set yet, so these are the targets carried over from ${name(addMonths(month, -1))}. ` : ""}
        {month !== months[0] ? `Saving here leaves ${name(months[0])} alone. ` : ""}
        {nextOwn ? `These targets hold until ${name(nextOwn)}, which has its own targets.` : `These targets carry over to later months until you set new ones.`}
      </p>
      <form key={month} action={saveTargetsAction} className="space-y-4">
        <input type="hidden" name="month" value={month} />
        <section className="space-y-3 rounded-2xl border border-slate-200 bg-white p-4">
          <h2 className="font-semibold text-slate-900">Company · {monthLabel(month)}</h2>
          {TARGETS.map((t) => (
            <label key={t.key} className="block text-sm font-medium text-slate-800">{label(t.label)} {unitWord[t.unit] && <span className="text-slate-400">({unitWord[t.unit]})</span>}
              <input name={`t:${t.key}:`} defaultValue={String(val(t.key))} inputMode="decimal" placeholder={t.key === "min_margin" ? `${marginWarn} (quote warning today)` : ""}
                className="mt-1 block w-full max-w-xs rounded-md border border-slate-300 px-2 py-1.5" />
              <span className="mt-0.5 block text-xs font-normal text-slate-500">{t.help}</span></label>
          ))}
        </section>
        {reps.length > 0 && (
          <section className="overflow-x-auto rounded-2xl border border-slate-200 bg-white p-4">
            <h2 className="font-semibold text-slate-900">Per sales rep · {monthLabel(month)} <span className="text-xs font-normal text-slate-500">(blank = use the company close rate; no personal revenue goal)</span></h2>
            <table className="mt-2 w-full min-w-[30rem] text-sm">
              <thead><tr className="text-left text-xs text-slate-500"><th className="py-1">Rep</th>{perRep.map((t) => <th key={t.key}>{label(t.label)}</th>)}</tr></thead>
              <tbody className="divide-y divide-slate-100">
                {reps.map((r) => (
                  <tr key={r.id}><td className="py-1.5 pr-2 font-medium">{r.name}</td>
                    {perRep.map((t) => <td key={t.key} className="pr-2"><input name={`t:${t.key}:${r.id}`} defaultValue={String(val(t.key, r.id))} inputMode="decimal" aria-label={`${r.name} ${t.label}`} className="w-28 rounded-md border border-slate-300 px-2 py-1" /></td>)}
                  </tr>
                ))}
              </tbody>
            </table>
          </section>
        )}
        <button className="rounded-md bg-violet-700 px-4 py-2 text-sm font-medium text-white">Save {name(month)} targets</button>
      </form>
    </div>
  );
}
