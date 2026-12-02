"use client";
import { useEffect, useState } from "react";
import { searchCalendarCustomersAction } from "@/app/(app)/schedule/actions";

export type CustomerHit = { id: string; name: string; street: string; city: string; zip: string };

/**
 * Pick an existing customer as you type. Puts the customer id in the form, plus their street/city/zip so the
 * booking map in the same form can show where they are next to the day's other appointments.
 */
export function CustomerField({ initial, required }: { initial?: CustomerHit | null; required?: boolean }) {
  const [q, setQ] = useState("");
  const [hits, setHits] = useState<CustomerHit[]>([]);
  const [busy, setBusy] = useState(false);
  const [pick, setPick] = useState<CustomerHit | null>(initial ?? null);
  useEffect(() => {
    if (pick || q.trim().length < 2) { setHits([]); return; }
    let live = true;
    const t = setTimeout(async () => { setBusy(true); const r = await searchCalendarCustomersAction(q); if (live) { setHits(r); setBusy(false); } }, 250);
    return () => { live = false; clearTimeout(t); };
  }, [q, pick]);
  const where = (h: CustomerHit) => [h.street, h.city].filter(Boolean).join(", ");
  // Tell the map (it listens for changes on the form) that the address changed.
  useEffect(() => { document.querySelector<HTMLInputElement>("input[name=street]")?.dispatchEvent(new Event("change", { bubbles: true })); }, [pick]);
  return (
    <div className="space-y-2">
      <input type="hidden" name="customerId" value={pick?.id ?? ""} />
      <input type="hidden" name="street" value={pick?.street ?? ""} />
      <input type="hidden" name="city" value={pick?.city ?? ""} />
      <input type="hidden" name="zip" value={pick?.zip ?? ""} />
      {pick ? (
        <div className="flex items-center gap-3 rounded-xl border border-violet-300 bg-violet-50 px-4 py-3">
          <span className="min-w-0 flex-1"><span className="block truncate font-semibold text-slate-900">{pick.name}</span>
            <span className="block truncate text-sm text-slate-600">{where(pick) || "No address on file"}</span></span>
          <button type="button" onClick={() => { setPick(null); setQ(""); }} className="shrink-0 rounded-full px-3 py-1 text-sm font-medium text-violet-700 hover:bg-violet-100">Change</button>
        </div>
      ) : (
        <>
          <input autoFocus value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search name, phone or street" required={required && !pick}
            className="w-full rounded-xl border border-slate-300 bg-white px-4 py-3 text-base" />
          {busy && <p className="px-1 text-sm text-slate-500">Searching…</p>}
          {hits.length > 0 && (
            <ul className="divide-y divide-slate-100 overflow-hidden rounded-xl border border-slate-200 bg-white">
              {hits.map((h) => (
                <li key={h.id}><button type="button" onClick={() => setPick(h)} className="block w-full px-4 py-3 text-left hover:bg-slate-50 active:bg-slate-100">
                  <span className="block truncate font-semibold text-slate-900">{h.name}</span>
                  <span className="block truncate text-sm text-slate-500">{where(h) || "No address"}</span></button></li>
              ))}
            </ul>
          )}
          {!busy && q.trim().length >= 2 && !hits.length && <p className="px-1 text-sm text-slate-500">No customers match.</p>}
        </>
      )}
    </div>
  );
}
