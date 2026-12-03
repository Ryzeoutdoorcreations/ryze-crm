"use client";
import { useEffect, useState } from "react";

export type PickedCustomer = { id: string; name: string; sub: string };

/** Search-as-you-type client picker (name, phone, email or street). */
export function CustomerPicker({ search, onPick, autoFocus = false, placeholder = "Search clients by name, phone or address" }: {
  search: (q: string) => Promise<PickedCustomer[]>; onPick: (c: PickedCustomer) => void; autoFocus?: boolean; placeholder?: string;
}) {
  const [q, setQ] = useState("");
  const [rows, setRows] = useState<PickedCustomer[]>([]);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    if (q.trim().length < 2) { setRows([]); return; }
    let live = true;
    setBusy(true);
    const t = setTimeout(async () => { const r = await search(q).catch(() => []); if (live) { setRows(r); setBusy(false); } }, 250);
    return () => { live = false; clearTimeout(t); };
  }, [q, search]);
  return (
    <div className="space-y-2">
      <input value={q} onChange={(e) => setQ(e.target.value)} autoFocus={autoFocus} placeholder={placeholder} type="search" enterKeyHint="search"
        className="block w-full rounded-xl border border-slate-300 bg-white px-3 py-2.5 text-base outline-none focus:border-violet-500 focus:ring-2 focus:ring-violet-200" />
      {q.trim().length >= 2 && (
        <ul className="divide-y divide-slate-100 overflow-hidden rounded-xl border border-slate-200 bg-white">
          {rows.map((c) => (
            <li key={c.id}><button type="button" onClick={() => onPick(c)} className="block w-full px-3 py-2.5 text-left active:bg-violet-50">
              <span className="block font-medium text-slate-900">{c.name}</span>{c.sub && <span className="block text-xs text-slate-500">{c.sub}</span>}</button></li>))}
          {!rows.length && <li className="px-3 py-2.5 text-sm text-slate-500">{busy ? "Searching…" : "No clients found."}</li>}
        </ul>)}
    </div>
  );
}
