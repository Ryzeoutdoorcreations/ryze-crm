"use client";
import { useCallback, useEffect, useRef, useState, type KeyboardEvent } from "react";
import { loadOpenSlots, type PickerData } from "@/app/(app)/slots/picker-actions";

/**
 * Open slots inside a booking form (David, 2026-12-02): pick a day, tap an open time, and the form's date and time
 * fields fill in. Shows how many appointments are already booked near the customer (same region as the City typed).
 * Refreshes when the city changes and every minute, so a time someone else just took drops off.
 */
export function OpenSlotsPicker({ dateField = "apptDate", timeField = "apptTime", large = false, area }: { dateField?: string; timeField?: string; large?: boolean;
  /** Start on this board (e.g. "tucson" from the Tucson open slots page) instead of following the city typed */ area?: string }) {
  const ref = useRef<HTMLDivElement>(null);
  const [data, setData] = useState<PickerData | null>(null);
  // Which board: null follows the city typed (a Tucson address shows the Tucson times); tapping a tab pins one.
  const [manual, setManual] = useState<string | null>(area ?? null);
  const manualRef = useRef(manual);
  manualRef.current = manual;
  const shownArea = useRef<string | null>(null);
  const [day, setDay] = useState<string | null>(null);
  const [picked, setPicked] = useState<string | null>(null);
  const seq = useRef(0);
  const form = () => ref.current?.closest("form") ?? null;
  const field = (name: string) => form()?.elements.namedItem(name) as HTMLInputElement | HTMLSelectElement | null;

  const load = useCallback(async () => {
    const n = ++seq.current;
    const res = await loadOpenSlots(field("city")?.value ?? "", manualRef.current);
    if (n !== seq.current || !res) return;
    // A different board (the city moved to or from Tucson): start again on its first open day.
    if (shownArea.current !== null && shownArea.current !== res.area.key) setDay(null);
    shownArea.current = res.area.key;
    setData(res);
    // Start on the day already in the form, else the first day that still has room.
    setDay((cur) => cur ?? (res.days.find((d) => d.date === field(dateField)?.value && d.open > 0) ?? res.days.find((d) => d.open > 0) ?? res.days[0])?.date ?? null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [dateField]);

  useEffect(() => {
    load();
    const f = form();
    let t: ReturnType<typeof setTimeout> | undefined;
    const onInput = (e: Event) => { if ((e.target as HTMLInputElement)?.name === "city") { clearTimeout(t); t = setTimeout(load, 500); } };
    // Keep the highlighted time in step if someone changes the time or date by hand.
    const onChange = (e: Event) => {
      const name = (e.target as HTMLInputElement)?.name;
      if (name === timeField || name === dateField) setPicked(`${field(dateField)?.value} ${field(timeField)?.value}`);
    };
    f?.addEventListener("input", onInput);
    f?.addEventListener("change", onChange);
    const every = setInterval(() => { if (document.visibilityState === "visible") load(); }, 60_000);
    return () => { f?.removeEventListener("input", onInput); f?.removeEventListener("change", onChange); clearInterval(every); clearTimeout(t); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [load]);

  const pick = (date: string, time: string) => {
    const d = field(dateField), t = field(timeField);
    if (d) { d.value = date; d.dispatchEvent(new Event("change", { bubbles: true })); }
    if (t) { t.value = time; t.dispatchEvent(new Event("change", { bubbles: true })); }
    setPicked(`${date} ${time}`);
  };

  // Keyboard on a computer (David, 2026-12-09): the row of days is one Tab stop and the times are one more, like a
  // radio group. Arrow keys move along the row, Enter or Space picks. Without this, Tab walked through every day and time.
  const arrows = (e: KeyboardEvent<HTMLElement>, onMove?: (el: HTMLButtonElement) => void) => {
    const step = e.key === "ArrowRight" || e.key === "ArrowDown" ? 1 : e.key === "ArrowLeft" || e.key === "ArrowUp" ? -1 : e.key === "Home" ? -999 : e.key === "End" ? 999 : 0;
    if (!step) return;
    const btns = [...e.currentTarget.querySelectorAll<HTMLButtonElement>("button:not(:disabled)")];
    if (!btns.length) return;
    e.preventDefault();
    const at = btns.indexOf(document.activeElement as HTMLButtonElement);
    const next = btns[Math.max(0, Math.min(btns.length - 1, at < 0 ? 0 : at + step))];
    next.focus(); next.scrollIntoView({ block: "nearest", inline: "nearest" });
    onMove?.(next);
  };

  const switchArea = (key: string) => { setManual(key); manualRef.current = key; setDay(null); load(); };

  const shown = data?.days.find((d) => d.date === day);
  const far = !!data?.area.key;
  const wrongBoard = data && data.cityArea != null && data.cityArea !== data.area.key;
  // Which time gets the Tab stop: the one picked, else the first open one.
  const tabTime = shown?.slots.find((s) => picked === `${shown.date} ${s.time}` && s.open > 0)?.time ?? shown?.slots.find((s) => s.open > 0)?.time;
  const total = data?.days.reduce((n, d) => n + d.open, 0) ?? 0;
  return (
    <div ref={ref} className={`min-w-0 rounded-xl border bg-white p-3 ${far ? "border-orange-300" : "border-slate-200"}`} data-testid="open-slots-picker">
      {data && data.areas.length > 1 && (
        <div role="tablist" aria-label="Booking area" className="-mx-1 mb-2 flex gap-1.5 overflow-x-auto px-1 [scrollbar-width:none]">
          {data.areas.map((a) => {
            const on = a.key === data.area.key;
            return (
              <button key={a.key || "main"} type="button" role="tab" aria-selected={on} onClick={() => switchArea(a.key)} data-area={a.key || "main"}
                className={`shrink-0 rounded-full border px-3 py-1.5 text-sm font-medium ${on ? (a.key ? "border-orange-600 bg-orange-600 text-white" : "border-violet-700 bg-violet-700 text-white")
                  : "border-slate-300 bg-white text-slate-700"}`}>{a.key ? `🚗 ${a.name}` : a.name}</button>
            );
          })}
        </div>
      )}
      <div className="flex items-baseline justify-between gap-2">
        <p className={`shrink-0 font-semibold text-slate-900 ${large ? "text-lg" : ""}`}>{far ? `${data?.area.name} slots` : "Open slots"}</p>
        <p className="text-right text-xs text-slate-500">{data ? (data.region ? <>Near <b className="text-teal-700">{data.region}</b></> : "Type a city to see nearby") : "Loading…"}</p>
      </div>
      {far && <p className="mt-1 text-xs text-orange-800">Out-of-town times. Only {data?.area.name} appointments count here, so they don&apos;t take Phoenix-area slots.</p>}
      {wrongBoard && <p className="mt-2 rounded-lg border border-amber-300 bg-amber-50 px-2.5 py-1.5 text-sm text-amber-900">
        This address is in {data.areas.find((a) => a.key === data.cityArea)?.name ?? "another area"}.{" "}
        <button type="button" onClick={() => switchArea(data.cityArea!)} className="font-semibold underline">Show {data.areas.find((a) => a.key === data.cityArea)?.name} times</button></p>}
      {data && !total && <p className="mt-2 text-sm text-slate-500">Every time is full right now. You can still pick a time below.</p>}
      {data && (
        <>
          <div role="radiogroup" aria-label="Day" className="-mx-3 mt-2 flex gap-1.5 overflow-x-auto px-3 py-1 [scrollbar-width:none]"
            onKeyDown={(e) => arrows(e, (b) => b.dataset.day && setDay(b.dataset.day))}>
            {data.days.map((d) => (
              <button key={d.date} type="button" onClick={() => setDay(d.date)} disabled={d.closed} data-day={d.date}
                role="radio" aria-checked={day === d.date} tabIndex={day === d.date ? 0 : -1}
                className={`flex outline-none focus-visible:ring-2 focus-visible:ring-violet-400 focus-visible:ring-offset-1 min-w-[4.5rem] shrink-0 flex-col items-center rounded-lg border px-2 py-1.5 ${day === d.date ? "border-violet-700 bg-violet-700 text-white"
                  : d.closed ? "border-slate-200 bg-slate-50 text-slate-400" : "border-slate-300 bg-white text-slate-800"}`}>
                <span className="text-xs font-medium">{d.label}</span>
                <span className="text-[11px] opacity-80">{d.sub}</span>
                <span className={`text-sm font-bold ${day === d.date ? "" : d.open ? "text-green-700" : "text-slate-400"}`}>{d.closed ? "Closed" : d.open ? `${d.open} open` : "Full"}</span>
              </button>
            ))}
          </div>
          {shown && !shown.closed && (
            <div role="radiogroup" aria-label="Time" className={`mt-2 grid gap-2 ${"grid-cols-3 sm:grid-cols-5"}`} onKeyDown={(e) => arrows(e)}>
              {shown.slots.map((s) => {
                const on = picked === `${shown.date} ${s.time}`;
                const can = s.open > 0;
                return (
                  <button key={s.time} type="button" disabled={!can} onClick={() => pick(shown.date, s.time)}
                    role="radio" aria-checked={on} tabIndex={s.time === tabTime ? 0 : -1}
                    className={`rounded-xl outline-none focus-visible:ring-2 focus-visible:ring-violet-400 focus-visible:ring-offset-1 border px-2 py-2 text-center ${on ? "border-violet-700 bg-violet-700 text-white ring-2 ring-violet-300"
                      : can ? "border-green-300 bg-green-50 text-slate-900 active:bg-green-100" : "border-slate-200 bg-slate-50 text-slate-400"}`}>
                    <span className={`block font-semibold ${large ? "text-lg" : "text-base"}`}>{s.label}</span>
                    <span className={`block text-sm ${on ? "text-white" : can ? "text-green-700" : ""}`}>{s.past ? "Past" : can ? `${s.open} open` : "Full"}</span>
                    {s.near > 0 && <span className={`mt-0.5 block whitespace-nowrap text-xs font-medium ${on ? "text-white/90" : "text-teal-700"}`}>📍{s.near} nearby</span>}
                  </button>
                );
              })}
            </div>
          )}
          {picked && <p className="mt-2 text-sm text-slate-600">Picked: <b>{data.days.find((d) => picked.startsWith(d.date))?.label} {data.days.find((d) => picked.startsWith(d.date))?.sub}</b>{" "}
            at <b>{data.days.flatMap((d) => d.slots).find((x) => picked.endsWith(x.time))?.label ?? picked.slice(11)}</b></p>}
        </>
      )}
    </div>
  );
}
