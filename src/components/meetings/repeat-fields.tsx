"use client";
import { useMemo, useState } from "react";
import { plusDays, seriesDays, weekdayOf, WEEKDAYS } from "@/lib/time-off-repeat";

/** The date, and how often the meeting repeats. */
export function RepeatFields({ day: first, today, field, lab }: { day: string; today: string; field: string; lab: string }) {
  const [day, setDay] = useState(first);
  const [how, setHow] = useState("once");
  const [until, setUntil] = useState(plusDays(first, 84));
  const weekdays = useMemo(() => (how === "workdays" ? [1, 2, 3, 4, 5] : [weekdayOf(day || first)]), [how, day, first]);
  const note = useMemo(() => {
    if (how === "once" || !day) return "";
    try { const n = seriesDays(day, { mode: "weekly", weekdays, every: how === "two" ? 2 : 1, until }).length; return `${n} meeting${n === 1 ? "" : "s"} on the calendar`; } catch (e) { return (e as Error).message; }
  }, [how, day, until, weekdays]);
  const dayName = WEEKDAYS[weekdayOf(day || first)];
  return (
    <>
      <div className="grid grid-cols-2 gap-3">
        <label className={lab}><span>Date</span><input type="date" name="day" value={day} min={today} required onChange={(e) => setDay(e.target.value)} className={field} /></label>
        <label className={lab}><span>Repeats</span>
          <select name="repeat" value={how} onChange={(e) => setHow(e.target.value)} className={field}>
            <option value="once">Just once</option><option value="week">Every {dayName}</option><option value="two">Every other {dayName}</option><option value="workdays">Every weekday</option>
          </select></label>
      </div>
      {how !== "once" && (
        <div className="grid grid-cols-2 items-end gap-3">
          <label className={lab}><span>Until</span><input type="date" name="until" value={until} min={day} required onChange={(e) => setUntil(e.target.value)} className={field} /></label>
          <p className="pb-3 text-sm text-slate-600">{note}</p>
          {weekdays.map((w) => <input key={w} type="hidden" name="weekdays" value={w} />)}
        </div>)}
    </>
  );
}
