import Link from "next/link";
import { redirect } from "next/navigation";
import { getSession } from "@/lib/auth";
import { DayTimesFields } from "@/components/slots/day-times-fields";
import { AREA_CHOICES, canManageSlots, DOW_NAMES, outOfTownAreas, pickArea, slotConfig, timeLabel } from "@/lib/open-slots";
import { azAt, todayAz, TZ } from "@/lib/events";
import { clearDayAction, saveAreasAction, saveWeekAction } from "../actions";

const ORDER = [1, 2, 3, 4, 5, 6, 0]; // Monday first, like the team's week

/** Managers: each day of the week's own start times, and how many appointments each time takes. */
export default async function SlotsEditPage({ searchParams }: { searchParams: Promise<{ error?: string; cleared?: string; ok?: string; area?: string }> }) {
  const session = await getSession();
  if (!session) redirect("/login");
  if (!canManageSlots(session)) redirect("/slots");
  const sp = await searchParams;
  const areas = await outOfTownAreas();
  const area = pickArea(areas, sp.area);
  const cfg = await slotConfig(area.key);
  const today = todayAz();
  // Dates with their own one-day times win over the usual week, so list them where the week is edited.
  const oneDay = Object.entries(cfg.dates).filter(([d]) => d >= today).sort(([a], [b]) => a.localeCompare(b));
  const dow = (date: string) => azAt(date, "12:00").getUTCDay();
  const dateLabel = (date: string) => azAt(date, "12:00").toLocaleDateString("en-US", { timeZone: TZ, weekday: "short", month: "short", day: "numeric" });

  return (
    <div className="mx-auto max-w-4xl space-y-4">
      <div className="flex items-baseline justify-between gap-3">
        <h1 className="text-2xl font-bold text-slate-900">{area.key ? `Edit ${area.name} slots` : "Edit open slots"}</h1>
        <Link href={area.key ? `/slots?area=${area.key}` : "/slots"} className="text-sm font-medium text-violet-700 hover:underline">‹ Back to the board</Link>
      </div>
      {sp.cleared && <p className="rounded-md border border-green-200 bg-green-50 px-4 py-2 text-sm text-green-900">{dateLabel(sp.cleared)} now uses its usual times.</p>}
      {sp.ok && <p className="rounded-md border border-green-200 bg-green-50 px-4 py-2 text-sm text-green-900">{sp.ok}</p>}
      {areas.length > 0 && (
        <nav aria-label="Booking area" className="flex gap-2 overflow-x-auto [scrollbar-width:none]">
          {[{ key: "", name: "Phoenix area" }, ...areas].map((a) => (
            <Link key={a.key || "main"} href={a.key ? `/slots/edit?area=${a.key}` : "/slots/edit"} aria-current={a.key === area.key ? "page" : undefined}
              className={`shrink-0 rounded-full border px-4 py-2 text-sm font-semibold ${a.key === area.key ? (a.key ? "border-orange-600 bg-orange-600 text-white" : "border-violet-700 bg-violet-700 text-white") : "border-slate-300 bg-white text-slate-700"}`}>
              {a.key ? `🚗 ${a.name}` : a.name}</Link>
          ))}
        </nav>
      )}
      {sp.error && <p className="rounded-md border border-red-200 bg-red-50 px-4 py-2 text-sm text-red-800">{sp.error}</p>}
      <p className="text-sm text-slate-500">Set each day&apos;s start times and how many sales appointments each one takes (usually the number of reps working).
        To drop a time, set it to &ldquo;Pick a time&rdquo; or 0. A day with no times is closed. To change one date only (a holiday, a rep off), use &ldquo;Change this day only&rdquo; on the board.</p>
      {area.key && <p className="rounded-xl border border-orange-200 bg-orange-50 px-4 py-3 text-sm text-orange-900">These are the {area.name} times only: usually just the days a rep drives down.
        Close a day by taking all its times off. Rep time off doesn&apos;t change these numbers, so set them to how many {area.name} appointments that rep can run.</p>}
      <form action={saveWeekAction} className="space-y-4">
        <input type="hidden" name="area" value={area.key} />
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
                {oneDay.filter(([date]) => dow(date) === d).map(([date, times]) => (
                  <div key={date} className="mt-3 rounded-lg border border-amber-200 bg-amber-50 p-3 text-sm text-amber-900">
                    <p><b>{dateLabel(date)}</b> has its own times for that date only ({Object.keys(times).length ? Object.keys(times).map(timeLabel).join(", ") : "closed"}),
                      so changes here won&apos;t show on that date.</p>
                    <button formAction={clearDayAction.bind(null, date, area.key)} className="mt-2 rounded-md border border-amber-300 bg-white px-3 py-1.5 font-medium text-amber-900">Use the usual {DOW_NAMES[d]} times</button>
                  </div>
                ))}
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
              <option value="27">Four weeks</option>
              <option value="41">Six weeks</option>
              <option value="59">Two months</option>
              <option value="89">Three months</option>
              {![6, 13, 20, 27, 41, 59, 89].includes(cfg.daysAhead) && <option value={String(cfg.daysAhead)}>Today + {cfg.daysAhead} days</option>}
            </select></label>
          <p className="mt-1 text-xs text-slate-500">This is also how far ahead setters and ambassadors can book into this board. You can set any single date further out with &ldquo;Set any date&rdquo; on the board.{area.key ? ` Each area has its own setting.` : ""}
            {" "}It doesn&apos;t change how far customers can book themselves online (Settings › Online booking).</p>
        </section>
        <button className={`w-full rounded-xl px-4 py-3 font-semibold text-white sm:w-auto ${area.key ? "bg-orange-600 active:bg-orange-700" : "bg-violet-700 active:bg-violet-800"}`}>Save{area.key ? ` ${area.name} times` : ""}</button>
      </form>
      {!area.key && (
        <form action={saveAreasAction} className="space-y-3 rounded-2xl border border-slate-200 bg-white p-4" data-testid="out-of-town-areas">
          <h2 className="font-semibold text-slate-900">🚗 Out-of-town booking</h2>
          <p className="text-sm text-slate-600">Each area ticked here gets its own board with its own times. Appointments with an address there count only on that board, not on the Phoenix-area one.</p>
          <div className="grid gap-2 sm:grid-cols-2">
            {AREA_CHOICES.map((r) => (
              <label key={r} className="flex items-center gap-2 rounded-lg border border-slate-200 px-3 py-2 text-sm text-slate-800">
                <input type="checkbox" name="region" value={r} defaultChecked={areas.some((a) => a.name === r)} className="h-5 w-5" /> {r}</label>
            ))}
          </div>
          <button className="rounded-lg border border-slate-300 px-4 py-2 text-sm font-semibold text-slate-800">Save areas</button>
        </form>
      )}
    </div>
  );
}
