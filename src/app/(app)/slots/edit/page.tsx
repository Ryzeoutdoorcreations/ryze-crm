import Link from "next/link";
import { redirect } from "next/navigation";
import { getSession } from "@/lib/auth";
import { DayTimesFields } from "@/components/slots/day-times-fields";
import { canManageSlots, DOW_NAMES, slotConfig, timeLabel } from "@/lib/open-slots";
import { saveWeekAction } from "../actions";

const ORDER = [1, 2, 3, 4, 5, 6, 0]; // Monday first, like the team's week

/** Managers: each day of the week's own start times, and how many appointments each time takes. */
export default async function SlotsEditPage({ searchParams }: { searchParams: Promise<{ error?: string }> }) {
  const session = await getSession();
  if (!session) redirect("/login");
  if (!canManageSlots(session)) redirect("/slots");
  const sp = await searchParams;
  const cfg = await slotConfig();

  return (
    <div className="mx-auto max-w-4xl space-y-4">
      <div className="flex items-baseline justify-between gap-3">
        <h1 className="text-2xl font-bold text-slate-900">Edit open slots</h1>
        <Link href="/slots" className="text-sm font-medium text-violet-700 hover:underline">‹ Back to the board</Link>
      </div>
      {sp.error && <p className="rounded-md border border-red-200 bg-red-50 px-4 py-2 text-sm text-red-800">{sp.error}</p>}
      <p className="text-sm text-slate-500">Set each day&apos;s start times and how many sales appointments each one takes (usually the number of reps working).
        To drop a time, set it to &ldquo;Pick a time&rdquo; or 0. A day with no times is closed. To change one date only (a holiday, a rep off), use &ldquo;Change this day only&rdquo; on the board.</p>
      <form action={saveWeekAction} className="space-y-4">
        <div className="grid gap-3 md:grid-cols-2">
          {ORDER.map((d) => {
            const day = cfg.week[String(d)] ?? {};
            const times = Object.keys(day);
            return (
              <section key={d} className="rounded-2xl border border-slate-200 bg-white p-4">
                <div className="flex items-baseline justify-between gap-2">
                  <h2 className="font-semibold text-slate-900">{DOW_NAMES[d]}</h2>
                  <span className="text-right text-xs text-slate-500">{times.length ? `${times.map(timeLabel).join(", ")} · ${Object.values(day).reduce((a, b) => a + b, 0)} total` : "Closed"}</span>
                </div>
                <label className="mt-2 block text-xs text-slate-600">Times
                  <select name={`copy_${d}`} defaultValue="" className="mt-0.5 block w-full rounded-md border border-slate-300 bg-white px-2 py-2 text-sm">
                    <option value="">Its own times (below)</option>
                    {ORDER.filter((o) => o !== d).map((o) => <option key={o} value={String(o)}>Same as {DOW_NAMES[o]}</option>)}
                  </select></label>
                <div className="mt-3"><DayTimesFields prefix={`d${d}_`} day={day} /></div>
              </section>
            );
          })}
        </div>
        <section className="rounded-2xl border border-slate-200 bg-white p-4">
          <label className="block text-sm font-medium text-slate-700">How far ahead the board shows
            <select name="daysAhead" defaultValue={String(cfg.daysAhead)} className="mt-1 block rounded-md border border-slate-300 bg-white px-2 py-2 text-sm">
              <option value="6">One week (today + 6 days)</option>
              <option value="13">Two weeks</option>
              <option value="20">Three weeks</option>
            </select></label>
        </section>
        <button className="w-full rounded-xl bg-violet-700 px-4 py-3 font-semibold text-white active:bg-violet-800 sm:w-auto">Save</button>
      </form>
    </div>
  );
}
