"use client";
import { useState } from "react";

const QUICK: [string, number][] = [["Tomorrow", 1], ["2 days", 2], ["1 week", 7], ["2 weeks", 14], ["1 month", 30]];
const addDays = (day: string, n: number) => {
  const d = new Date(`${day}T12:00:00-07:00`);
  return new Date(d.getTime() + n * 86_400_000).toLocaleDateString("en-CA", { timeZone: "America/Phoenix" });
};

/** Follow-up date: one-tap "Tomorrow / 1 week / 1 month" chips above a normal date box (thumb-sized for phones). */
export function FollowUpDay({ today, initial, className }: { today: string; initial: string; className: string }) {
  const [day, setDay] = useState(initial);
  return (
    <div className="space-y-2">
      <div className="flex flex-wrap gap-1.5">
        {QUICK.map(([label, n]) => {
          const d = addDays(today, n);
          return (
            <button key={label} type="button" onClick={() => setDay(d)} aria-pressed={day === d}
              className={`rounded-full border px-3 py-1.5 text-sm font-medium ${day === d ? "border-violet-500 bg-violet-100 text-violet-900" : "border-slate-300 bg-white text-slate-700"}`}>{label}</button>
          );
        })}
      </div>
      <input type="date" name="day" value={day} min={today} required onChange={(e) => setDay(e.target.value)} className={className} />
    </div>
  );
}
