"use client";
import { useMemo, useState } from "react";
import { seriesDays, plusDays, weekdayOf, shortDay, WEEKDAYS, MAX_SERIES_DAYS, type Repeat } from "@/lib/time-off-repeat";

type Mode = "once" | "dates" | "weekly";
type Scope = "one" | "following" | "all";
const field = "w-full rounded-xl border border-slate-300 bg-white px-3 py-2.5 text-base";
const lab = "block space-y-1 text-sm font-medium text-slate-700";
const seg = (on: boolean) => `flex-1 whitespace-nowrap rounded-lg px-2 py-2 text-center text-sm ${on ? "bg-white font-semibold text-slate-900 shadow-sm" : "text-slate-600"}`;

/**
 * The "when" part of the time off form (David, 2026-12-09): one time (a day or an all-day range), several picked days, or
 * every week on set weekdays until an end date, each with the same all-day or start/end window. When editing a day that
 * was booked with others, it asks whether the change is for just that day, that day and later, or all of them.
 */
export function TimeOffWhen({ day, endDay, start, end, allDay: allDay0, today, series }: {
  day: string; endDay: string; start: string; end: string; allDay: boolean; today: string;
  /** Set when editing: where this day sits among the days booked with it (null = a one-off or a new booking). */
  series?: { count: number; later: number; index: number } | null;
}) {
  const editing = series !== undefined;
  const [allDay, setAllDay] = useState(allDay0);
  const [mode, setMode] = useState<Mode>("once");
  const [scope, setScope] = useState<Scope>("one");
  const [picked, setPicked] = useState<string[]>(editing ? [] : [day]);
  const [first, setFirst] = useState(day);
  const [weekdays, setWeekdays] = useState<number[]>([weekdayOf(day)]);
  const [every, setEvery] = useState(1);
  const [until, setUntil] = useState(plusDays(day, 7 * 7));

  const repeat: Repeat = mode === "dates" ? { mode, dates: picked } : mode === "weekly" ? { mode, weekdays, every, until } : { mode: "once" };
  const preview = useMemo(() => {
    if (mode === "once") return null;
    try { return { days: seriesDays(first, repeat), error: "" }; } catch (e) { return { days: [] as string[], error: (e as Error).message }; }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mode, first, picked, weekdays, every, until]);

  const toggleWeekday = (n: number) => setWeekdays((w) => (w.includes(n) ? w.filter((x) => x !== n) : [...w, n].sort()));
  const sortedPicked = [...picked].sort();
  // Moving one day of a series keeps its date field; changing several keeps each day's own date, so the date hides.
  const seriesWide = !!series && scope !== "one";
  const dayValue = mode === "dates" ? sortedPicked[0] ?? "" : first;

  return (
    <div className="space-y-3 rounded-xl border border-slate-200 bg-slate-50 p-3">
      {!editing && (
        <div className="space-y-1.5">
          <p className="text-sm font-medium text-slate-700">How often</p>
          <div className="flex gap-1 rounded-xl bg-slate-200/70 p-1">
            <button type="button" onClick={() => setMode("once")} className={seg(mode === "once")}>One time</button>
            <button type="button" onClick={() => setMode("dates")} className={seg(mode === "dates")}>Pick days</button>
            <button type="button" onClick={() => setMode("weekly")} className={seg(mode === "weekly")}>Every week</button>
          </div>
        </div>
      )}
      <input type="hidden" name="repeat" value={editing ? "once" : mode} />

      {series && (
        <div className="space-y-1.5">
          <p className="text-sm font-medium text-slate-700">This is day {series.index + 1} of {series.count} booked together. Change…</p>
          <div className="flex gap-1 rounded-xl bg-slate-200/70 p-1">
            <button type="button" onClick={() => setScope("one")} className={seg(scope === "one")}>Just this day</button>
            {series.later > 1 && series.later < series.count && <button type="button" onClick={() => setScope("following")} className={seg(scope === "following")}>This &amp; later ({series.later})</button>}
            <button type="button" onClick={() => setScope("all")} className={seg(scope === "all")}>All {series.count}</button>
          </div>
          <input type="hidden" name="scope" value={scope} />
          {seriesWide && <p className="text-sm text-slate-500">Each day keeps its own date. The time, reason and person change on {scope === "all" ? `all ${series.count} days` : `this day and the ${series.later - 1} after it`}.</p>}
        </div>
      )}

      <label className="flex items-center gap-2">
        <input type="checkbox" name="allDay" value="1" checked={allDay} onChange={(e) => setAllDay(e.target.checked)} className="h-5 w-5 accent-violet-700" />
        <span className="text-base font-medium text-slate-800">All day</span>
      </label>

      {mode === "dates" ? (
        <>
          <input type="hidden" name="day" value={dayValue} />
          <input type="hidden" name="dates" value={sortedPicked.join(",")} />
          <MultiDayCalendar start={day} today={today} picked={picked} onToggle={(d) => setPicked((p) => (p.includes(d) ? p.filter((x) => x !== d) : [...p, d]))} />
        </>
      ) : mode === "weekly" ? (
        <>
          <input type="hidden" name="day" value={first} />
          <div className="grid grid-cols-2 gap-3">
            <label className={lab}><span>Starting</span><input type="date" value={first} onChange={(e) => { setFirst(e.target.value); if (e.target.value) setWeekdays((w) => (w.length ? w : [weekdayOf(e.target.value)])); }} required className={field} /></label>
            <label className={lab}><span>Until</span><input type="date" name="until" value={until} min={first} onChange={(e) => setUntil(e.target.value)} required className={field} /></label>
          </div>
          <div className="space-y-1.5">
            <p className="text-sm font-medium text-slate-700">On</p>
            <div className="grid grid-cols-7 gap-1">
              {WEEKDAYS.map((w, n) => (
                <label key={w} className="flex h-11 cursor-pointer select-none items-center justify-center rounded-xl border border-slate-300 bg-white text-sm font-medium text-slate-700 has-[:checked]:border-violet-600 has-[:checked]:bg-violet-700 has-[:checked]:text-white">
                  <input type="checkbox" name="weekdays" value={n} checked={weekdays.includes(n)} onChange={() => toggleWeekday(n)} className="sr-only" />{w}
                </label>
              ))}
            </div>
          </div>
          <label className={lab}><span>Repeats</span>
            <select name="every" value={every} onChange={(e) => setEvery(Number(e.target.value))} className={field}>
              <option value={1}>Every week</option><option value={2}>Every other week</option>
            </select></label>
        </>
      ) : seriesWide ? (
        <input type="hidden" name="day" value={day} />
      ) : (
        <div className="grid grid-cols-2 gap-3">
          <label className={lab}><span>Date</span><input type="date" name="day" value={first} onChange={(e) => setFirst(e.target.value)} required className={field} /></label>
          {allDay && !series && <label className={lab}><span>Through</span><input type="date" name="endDay" defaultValue={endDay} min={first} className={field} /></label>}
        </div>
      )}

      {!allDay && (
        <div className="grid grid-cols-2 gap-3">
          <label className={lab}><span>Starts</span><input type="time" name="start" defaultValue={start} step={900} required className={field} /></label>
          <label className={lab}><span>Ends</span><input type="time" name="end" defaultValue={end} step={900} required className={field} /></label>
        </div>
      )}

      {preview && (
        preview.error ? <p className="rounded-xl bg-amber-50 px-3 py-2 text-sm text-amber-800">{preview.error}</p> : (
          <div className="rounded-xl bg-white px-3 py-2 text-sm text-slate-700">
            <p className="font-semibold text-slate-900">{preview.days.length} {preview.days.length === 1 ? "day" : "days"}{allDay ? ", all day" : ""}</p>
            <p className="mt-0.5 text-slate-600">{preview.days.slice(0, 12).map(shortDay).join(" · ")}{preview.days.length > 12 ? ` · +${preview.days.length - 12} more` : ""}</p>
            {preview.days.length >= MAX_SERIES_DAYS && <p className="mt-1 text-amber-700">That&apos;s the most one booking can hold.</p>}
          </div>
        )
      )}
    </div>
  );
}

/** A month grid where each tap turns a day on or off. Arrows move between months. */
export function MultiDayCalendar({ start, today, picked, onToggle, empty = "Tap each day they're off." }: { start: string; today: string; picked: string[]; onToggle: (d: string) => void; empty?: string }) {
  const [month, setMonth] = useState(start.slice(0, 7));
  const firstOfMonth = `${month}-01`;
  const lead = weekdayOf(firstOfMonth);
  const cells: (string | null)[] = Array.from({ length: lead }, () => null);
  for (let d = firstOfMonth; d.startsWith(month); d = plusDays(d, 1)) cells.push(d);
  const shift = (n: number) => {
    const [y, m] = month.split("-").map(Number);
    const t = new Date(Date.UTC(y, m - 1 + n, 1));
    setMonth(`${t.getUTCFullYear()}-${String(t.getUTCMonth() + 1).padStart(2, "0")}`);
  };
  const title = new Date(`${firstOfMonth}T12:00:00-07:00`).toLocaleDateString("en-US", { timeZone: "America/Phoenix", month: "long", year: "numeric" });
  return (
    <div className="rounded-xl border border-slate-200 bg-white p-2">
      <div className="mb-1 flex items-center justify-between">
        <button type="button" onClick={() => shift(-1)} className="flex h-10 w-10 items-center justify-center rounded-full text-2xl text-slate-600 hover:bg-slate-100" aria-label="Previous month">‹</button>
        <p className="text-base font-semibold text-slate-900">{title}</p>
        <button type="button" onClick={() => shift(1)} className="flex h-10 w-10 items-center justify-center rounded-full text-2xl text-slate-600 hover:bg-slate-100" aria-label="Next month">›</button>
      </div>
      <div className="grid grid-cols-7 text-center text-xs font-medium text-slate-500">{WEEKDAYS.map((w) => <span key={w} className="py-1">{w[0]}</span>)}</div>
      <div className="grid grid-cols-7 gap-1">
        {cells.map((d, i) => {
          if (!d) return <span key={`x${i}`} />;
          const on = picked.includes(d), past = d < today;
          return (
            <button key={d} type="button" onClick={() => onToggle(d)} aria-pressed={on}
              className={`flex h-11 items-center justify-center rounded-xl text-base font-medium ${on ? "bg-violet-700 text-white" : past ? "text-slate-400 hover:bg-slate-100" : d === today ? "text-violet-700 ring-1 ring-violet-300 hover:bg-violet-50" : "text-slate-800 hover:bg-slate-100"}`}>
              {Number(d.slice(8))}
            </button>
          );
        })}
      </div>
      <p className="mt-2 px-1 text-sm text-slate-500">{picked.length ? `${picked.length} picked. Tap a day again to take it off.` : empty}</p>
    </div>
  );
}
