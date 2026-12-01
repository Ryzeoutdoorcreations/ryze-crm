import Link from "next/link";
import { redirect } from "next/navigation";
import { getSession } from "@/lib/auth";
import { TimeSelect } from "@/components/time-select";
import { canManageSlots, DOW_NAMES, slotConfig } from "@/lib/open-slots";
import { saveWeekAction } from "../actions";

const ORDER = [1, 2, 3, 4, 5, 6, 0]; // Monday first, like the team's week

/** Managers: the start times, and how many appointments each time takes on each day of the week. */
export default async function SlotsEditPage({ searchParams }: { searchParams: Promise<{ error?: string }> }) {
  const session = await getSession();
  if (!session) redirect("/login");
  if (!canManageSlots(session)) redirect("/slots");
  const sp = await searchParams;
  const cfg = await slotConfig();
  // Existing times, plus two empty rows to add more.
  const rows = [...cfg.times, "", ""];
  const cell = "w-full min-w-[2.1rem] rounded-md border border-slate-300 bg-white px-0 py-1.5 text-center text-base tabular-nums";

  return (
    <div className="mx-auto max-w-3xl space-y-4">
      <div className="flex items-baseline justify-between gap-3">
        <h1 className="text-2xl font-bold text-slate-900">Edit open slots</h1>
        <Link href="/slots" className="text-sm font-medium text-violet-700 hover:underline">‹ Back to the board</Link>
      </div>
      {sp.error && <p className="rounded-md border border-red-200 bg-red-50 px-4 py-2 text-sm text-red-800">{sp.error}</p>}
      <form action={saveWeekAction} className="space-y-4">
        <section className="rounded-2xl border border-slate-200 bg-white p-4">
          <h2 className="font-semibold text-slate-900">Your usual week</h2>
          <p className="mt-1 text-sm text-slate-500">For each start time, how many sales appointments it can take on that day (usually the number of reps working). 0 = none.
            To drop a time, set it to &ldquo;Pick a time&rdquo;.</p>
          <div className="-mx-4 mt-3 overflow-x-auto px-4">
            <table className="w-full border-separate border-spacing-0.5 text-sm sm:border-spacing-1">
              <thead>
                <tr className="text-xs text-slate-500">
                  <th className="text-left font-medium">Time</th>
                  {ORDER.map((d) => <th key={d} className="font-medium">{DOW_NAMES[d].slice(0, 3)}</th>)}
                </tr>
              </thead>
              <tbody>
                {rows.map((t, r) => (
                  <tr key={r}>
                    <td className="min-w-[5.5rem]"><input type="hidden" name="row" value={r} />
                      <TimeSelect name={`time_${r}`} defaultValue={t || undefined} className="w-full rounded-md border border-slate-300 bg-white px-1 py-1.5 text-xs sm:text-sm" /></td>
                    {ORDER.map((d) => (
                      <td key={d}><input type="number" name={`c_${d}_${r}`} min={0} max={50} inputMode="numeric" aria-label={`${DOW_NAMES[d]} ${t}`}
                        defaultValue={t ? cfg.week[String(d)]?.[t] ?? 0 : 0} className={cell} /></td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
        <section className="rounded-2xl border border-slate-200 bg-white p-4">
          <label className="block text-sm font-medium text-slate-700">How far ahead the board shows
            <select name="daysAhead" defaultValue={String(cfg.daysAhead)} className="mt-1 block rounded-md border border-slate-300 bg-white px-2 py-2 text-sm">
              <option value="6">One week (today + 6 days)</option>
              <option value="13">Two weeks</option>
              <option value="20">Three weeks</option>
            </select></label>
          <p className="mt-2 text-sm text-slate-500">To change a single day (a rep is off, a holiday), use &ldquo;Change this day only&rdquo; on the board.</p>
        </section>
        <button className="w-full rounded-xl bg-violet-700 px-4 py-3 font-semibold text-white active:bg-violet-800 sm:w-auto">Save</button>
      </form>
    </div>
  );
}
