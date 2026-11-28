"use client";
import type { DayMap } from "@/lib/day-map";
import { AppointmentMap } from "./appointment-map";

/** Map plus the day's list. `onPickDay` makes the "nearby days" clickable. */
export function DayMapPanel({ data, onPickDay, dayHref, compact = false, mapHeight }: { data: DayMap; onPickDay?: (day: string) => void; dayHref?: string; compact?: boolean; mapHeight?: number }) {
  return (
    <div className="space-y-3">
      {data.lead && (
        data.lead.located ? (
          <div className="text-sm">
            <span className="font-medium text-slate-800">Reps already within 15 mi of {data.lead.name}: </span>
            {data.suggestions.length ? data.suggestions.map((s) => {
              const cls = `inline-block mr-2 mt-1 rounded-lg border px-2.5 py-1 text-left ${s.day === data.day ? "border-violet-600 bg-violet-50" : "border-slate-300 bg-white hover:bg-slate-50"}`;
              const body = <><b>{s.label}</b>: {s.count} nearby, closest {s.closest} mi ({s.closestTime}{s.closestRep ? `, ${s.closestRep}` : ""})</>;
              return dayHref ? <a key={s.day} href={`${dayHref}${s.day}`} className={cls}>{body}</a>
                : <button type="button" key={s.day} onClick={() => onPickDay?.(s.day)} className={cls}>{body}</button>;
            }) : <span className="text-slate-500">none in the next two weeks, so any day works.</span>}
          </div>
        ) : <p className="text-sm text-amber-800">Add a street and city to put {data.lead.name} on the map and see distances.</p>
      )}
      <div className={`grid gap-3 ${compact ? "md:grid-cols-[1fr_18rem]" : "lg:grid-cols-[1fr_22rem]"}`}>
        <AppointmentMap points={data.points} height={mapHeight ?? (compact ? 320 : 460)} />
        <div className="space-y-2">
          <p className="text-sm text-slate-600"><b>{data.dayLabel}</b>{data.regionCounts.length ? ` · ${data.regionCounts.map(([r, n]) => `${r}: ${n}`).join(" · ")}` : ""}</p>
          <ol className={`space-y-2 ${compact ? "max-h-80 overflow-y-auto pr-1" : ""}`}>
            {data.rows.map((r) => (
              <li key={r.id} className="bg-white rounded-lg border border-slate-200 p-2.5 text-sm">
                <div className="flex items-center gap-2">
                  <span className="inline-flex w-6 h-6 shrink-0 items-center justify-center rounded-full text-xs font-semibold text-white" style={{ background: r.color }}>{r.n}</span>
                  <span className="font-mono text-xs">{r.time}</span>
                  {r.dist !== null && <span className="ml-auto font-medium text-slate-800">{r.dist} mi</span>}
                </div>
                <p className="mt-1 font-medium text-slate-900">{r.customer}</p>
                <p className="text-slate-600">{r.address || "No address"}{r.region ? ` · ${r.region}` : ""}</p>
                <p className={r.rep ? "text-slate-500" : "text-amber-700"}>{r.rep ?? "No rep yet"}{!r.onMap ? " · not on the map" : r.approx ? " · approximate pin" : ""}</p>
              </li>
            ))}
            {!data.rows.length && <li className="text-slate-500 text-sm text-center py-6">Nothing booked this day yet.</li>}
          </ol>
        </div>
      </div>
    </div>
  );
}
