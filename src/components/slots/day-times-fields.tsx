import { TimeSelect } from "@/components/time-select";

/**
 * One day's start times as rows of "time + how many appointments". Two empty rows are added to put in more times;
 * to drop a time, set it to "Pick a time" or 0. Field names start with `prefix` so a form can hold several days.
 */
export function DayTimesFields({ prefix, day, extra = 2 }: { prefix: string; day: Record<string, number>; extra?: number }) {
  const rows: [string, number][] = [...Object.entries(day).sort(([a], [b]) => a.localeCompare(b)), ...Array.from({ length: extra }, () => ["", 0] as [string, number])];
  return (
    <div className="space-y-1.5">
      <div className="grid grid-cols-[1fr_5.5rem] gap-2 text-xs text-slate-500"><span>Start time</span><span>How many</span></div>
      {rows.map(([t, n], r) => (
        <div key={r} className="grid grid-cols-[1fr_5.5rem] gap-2">
          <input type="hidden" name={`${prefix}row`} value={r} />
          <TimeSelect name={`${prefix}t_${r}`} defaultValue={t || undefined} className="w-full rounded-md border border-slate-300 bg-white px-2 py-2 text-base" />
          <input type="number" name={`${prefix}n_${r}`} min={0} max={50} inputMode="numeric" defaultValue={t ? n : ""} placeholder="0" aria-label={t ? `How many at ${t}` : "How many"}
            className="w-full rounded-md border border-slate-300 bg-white px-2 py-2 text-center text-base tabular-nums" />
        </div>
      ))}
    </div>
  );
}
