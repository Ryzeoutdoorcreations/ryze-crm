"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import { loadDayMap } from "@/app/(app)/calendar/actions";
import type { DayMap } from "@/lib/day-map";
import { DayMapPanel } from "./day-map-panel";

/**
 * Lives inside a booking form and shows the map for whatever date is picked in that form. For an existing lead
 * pass `leadId`; for a new lead the address typed into the same form is used. Loads only once it is on screen.
 */
export function LiveBookingMap({ leadId, dateField }: { leadId?: string; dateField: string }) {
  const ref = useRef<HTMLDivElement>(null);
  const [data, setData] = useState<DayMap | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [visible, setVisible] = useState(false);
  const seq = useRef(0);

  const form = () => ref.current?.closest("form") ?? null;
  const val = (name: string) => (form()?.elements.namedItem(name) as HTMLInputElement | null)?.value ?? "";

  const refresh = useCallback(async () => {
    const day = val(dateField);
    if (!day) return;
    const n = ++seq.current;
    setLoading(true);
    const name = [val("firstName"), val("lastName")].filter(Boolean).join(" ");
    const res = await loadDayMap({ day, leadId, street: val("street"), city: val("city"), zip: val("zip"), name: name || undefined });
    if (n !== seq.current) return;
    setLoading(false);
    if ("error" in res) setError(res.error); else { setError(null); setData(res); }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [leadId, dateField]);

  // Start loading when the booking section is opened (scrolled into view).
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const io = new IntersectionObserver((es) => { if (es.some((e) => e.isIntersecting)) { setVisible(true); io.disconnect(); } });
    io.observe(el);
    return () => io.disconnect();
  }, []);
  useEffect(() => { if (visible) refresh(); }, [visible, refresh]);

  // Reload when the date (or, for a new lead, the address) changes.
  useEffect(() => {
    const f = form();
    if (!f) return;
    const watch = new Set([dateField, ...(leadId ? [] : ["street", "city", "zip"])]);
    const onChange = (e: Event) => { if (visible && watch.has((e.target as HTMLInputElement).name)) refresh(); };
    f.addEventListener("change", onChange);
    return () => f.removeEventListener("change", onChange);
  }, [visible, refresh, dateField, leadId]);

  const pickDay = (day: string) => {
    const input = form()?.elements.namedItem(dateField) as HTMLInputElement | null;
    if (input) { input.value = day; input.dispatchEvent(new Event("change", { bubbles: true })); }
  };

  return (
    <div ref={ref} className="basis-full w-full sm:col-span-3 col-span-2 min-h-12">
      {loading && !data && <p className="text-sm text-slate-500 py-4">Loading the map…</p>}
      {error && <p className="text-sm text-red-700">{error}</p>}
      {data && <div className={loading ? "opacity-60 transition-opacity" : ""}><DayMapPanel data={data} onPickDay={pickDay} compact /></div>}
    </div>
  );
}
