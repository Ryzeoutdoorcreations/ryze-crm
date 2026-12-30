"use client";
import { useEffect, useMemo, useRef, useState } from "react";
import { eventDates, monthlyChoices, type EventRepeat, type MonthlyOn } from "@/lib/event-repeat";
import { plusDays, shortDay, weekdayOf, WEEKDAYS } from "@/lib/time-off-repeat";
import { MultiDayCalendar } from "@/components/schedule/time-off-when";

const input = "mt-1 block w-full rounded-lg border border-slate-300 bg-white px-3 py-2.5 text-base sm:text-sm";
const label = "block text-sm font-medium text-slate-700";
const MODES = [["once", "One time"], ["weekly", "Weekly"], ["monthly", "Monthly"], ["dates", "Pick days"]] as const;

/** The days of a new event: one time, every week, every month, or any days tapped on a calendar (David, 2026-12-30). */
export function EventWhen({ today, cost }: { today: string; cost: string }) {
  const [mode, setMode] = useState<EventRepeat["mode"]>("once");
  const [first, setFirst] = useState(today);
  const [last, setLast] = useState("");
  const [weekdays, setWeekdays] = useState<number[]>([weekdayOf(today)]);
  const [every, setEvery] = useState(1);
  const [on, setOn] = useState<MonthlyOn>("nth");
  const [until, setUntil] = useState(plusDays(today, 7 * 8));
  const [picked, setPicked] = useState<string[]>([]);
  const check = useRef<HTMLInputElement>(null);

  const choices = monthlyChoices(first);
  const monthlyOn = choices.some((c) => c.on === on) ? on : choices[0]?.on ?? "date";
  const days = [...picked].sort();
  const plan = useMemo(() => {
    if (mode === "once") return null;
    const r: EventRepeat = mode === "weekly" ? { mode, weekdays, every, until } : mode === "monthly" ? { mode, on: monthlyOn, until } : { mode: "dates", dates: picked };
    try { return { dates: eventDates(first, last, r), error: "" }; } catch (e) { return { dates: [], error: (e as Error).message }; }
  }, [mode, first, last, weekdays, every, until, monthlyOn, picked]);
  // A repeat that makes no dates stops the form here, so nothing typed below is lost.
  useEffect(() => check.current?.setCustomValidity(plan?.error ?? ""), [plan?.error]);

  const pickMode = (m: EventRepeat["mode"]) => {
    setMode(m);
    if (m === "weekly") setUntil(plusDays(first || today, 7 * 8));
    if (m === "monthly") setUntil(plusDays(first || today, 182));
    if (m === "dates" && !picked.length && first) setPicked([first]);
  };
  const pickFirst = (d: string) => {
    if (d) {
      if (first && weekdays.length === 1 && weekdays[0] === weekdayOf(first)) setWeekdays([weekdayOf(d)]);
      if (until < d) setUntil(plusDays(d, mode === "monthly" ? 182 : 7 * 8));
    }
    setFirst(d);
  };

  return (
    <div className="space-y-3" data-testid="event-when">
      <div className="space-y-1.5">
        <p className={label}>How often</p>
        <div className="flex gap-1 rounded-xl bg-slate-200/70 p-1">
          {MODES.map(([m, l]) => (
            <button key={m} type="button" aria-pressed={mode === m} onClick={() => pickMode(m)}
              className={`flex-1 whitespace-nowrap rounded-lg px-1 py-2 text-center text-sm ${mode === m ? "bg-white font-semibold text-slate-900 shadow-sm" : "text-slate-600"}`}>{l}</button>))}
        </div>
        <input type="hidden" name="repeat" value={mode} />
      </div>

      {mode === "dates" ? (
        <>
          <input type="hidden" name="startDay" value={days[0] ?? ""} />
          <input type="hidden" name="dates" value={days.join(",")} />
          <MultiDayCalendar start={first || today} today={today} picked={picked} empty="Tap each day the event is on."
            onToggle={(d) => setPicked((p) => (p.includes(d) ? p.filter((x) => x !== d) : [...p, d]))} />
        </>
      ) : (
        <div className="grid grid-cols-2 gap-3">
          <label className={label}>{mode === "once" ? "First day" : "Starting"}<input type="date" name="startDay" required value={first} onChange={(e) => pickFirst(e.target.value)} className={input} /></label>
          {mode === "weekly"
            ? <label className={label}>Until<input type="date" name="until" required value={until} min={first} onChange={(e) => setUntil(e.target.value)} className={input} /></label>
            : <label className={label}>Last day<input type="date" name="endDay" value={last} onChange={(e) => setLast(e.target.value)} className={input} /></label>}
        </div>
      )}
      {mode === "once" && <p className="text-xs text-slate-500">One-day event? Leave the last day empty.</p>}

      {mode === "weekly" && (
        <>
          <div className="space-y-1.5">
            <p className={label}>On</p>
            <div className="grid grid-cols-7 gap-1">
              {WEEKDAYS.map((w, n) => (
                <label key={w} className="flex h-11 cursor-pointer select-none items-center justify-center rounded-xl border border-slate-300 bg-white text-sm font-medium text-slate-700 has-[:checked]:border-violet-600 has-[:checked]:bg-violet-700 has-[:checked]:text-white">
                  <input type="checkbox" name="weekdays" value={n} checked={weekdays.includes(n)} onChange={() => setWeekdays((x) => (x.includes(n) ? x.filter((y) => y !== n) : [...x, n].sort()))} className="sr-only" />{w}
                </label>))}
            </div>
          </div>
          <label className={label}>Repeats
            <select name="every" value={every} onChange={(e) => setEvery(Number(e.target.value))} className={input}>
              <option value={1}>Every week</option><option value={2}>Every other week</option>
            </select></label>
        </>
      )}
      {mode === "monthly" && (
        <>
          <p className="text-xs text-slate-500">A one-day event? Leave the last day empty. A weekend show keeps its length every month.</p>
          <div className="grid gap-3 sm:grid-cols-2">
            <label className={label}>Repeats on
              <select name="monthlyOn" value={monthlyOn} onChange={(e) => setOn(e.target.value as MonthlyOn)} className={input}>
                {choices.map((c) => <option key={c.on} value={c.on}>{c.label}</option>)}
              </select></label>
            <label className={label}>Until<input type="date" name="until" required value={until} min={first} onChange={(e) => setUntil(e.target.value)} className={input} /></label>
          </div>
        </>
      )}

      {plan && (plan.error
        ? <p className="rounded-lg bg-amber-50 px-3 py-2 text-sm text-amber-800">{plan.error}</p>
        : (
          <div className="rounded-lg bg-slate-50 px-3 py-2 text-sm text-slate-600" data-testid="event-dates">
            <p className="font-semibold text-slate-900">Adds {plan.dates.length} {plan.dates.length === 1 ? "date" : "dates"}</p>
            <p className="mt-0.5">{plan.dates.slice(0, 12).map((d) => shortDay(d.startDay) + (d.endDay > d.startDay ? ` to ${shortDay(d.endDay)}` : "")).join(" · ")}{plan.dates.length > 12 ? ` · +${plan.dates.length - 12} more` : ""}</p>
            <p className="mt-1 text-xs text-slate-500">Dates that already have this event are skipped.</p>
          </div>))}
      <input ref={check} tabIndex={-1} aria-hidden className="sr-only" value="" onChange={() => undefined} />

      <div className={plan ? "grid grid-cols-2 gap-3" : ""}>
        <label className={label}>Booth or entry cost ($)<input name="cost" inputMode="decimal" defaultValue={cost} placeholder="For cost per lead" className={input} /></label>
        {plan && <label className={label}>That cost is
          <select name="costFor" className={input}><option value="each">For each date</option><option value="total">For all dates, split evenly</option></select></label>}
      </div>
    </div>
  );
}
