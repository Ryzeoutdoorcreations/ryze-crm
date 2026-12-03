"use client";
import { useState, useTransition } from "react";
import { setSymbolProducts } from "@/app/(app)/drawings/actions";

/** The price book items drawn as this shape: search, tick, saved straight away. */
export function SymbolProducts({ symbolId, products, chosen }: { symbolId: string; products: { id: string; name: string; section: string | null }[]; chosen: string[] }) {
  const [ids, setIds] = useState(chosen);
  const [q, setQ] = useState("");
  const [open, setOpen] = useState(false);
  const [saving, start] = useTransition();
  const save = (next: string[]) => { setIds(next); start(async () => { await setSymbolProducts(symbolId, next); }); };
  const byId = new Map(products.map((p) => [p.id, p]));
  const s = q.trim().toLowerCase();
  const found = products.filter((p) => !s || `${p.name} ${p.section ?? ""}`.toLowerCase().includes(s)).slice(0, 40);
  return (
    <div>
      <p className="text-xs font-medium text-slate-600">Attached to {saving && <span className="text-slate-400">(saving…)</span>}</p>
      <div className="mt-1 flex flex-wrap gap-1.5">
        {ids.map((id) => <span key={id} className="inline-flex items-center gap-1 rounded-full bg-violet-50 py-1 pl-3 pr-1 text-sm text-violet-900">{byId.get(id)?.name ?? "Item no longer active"}
          <button onClick={() => save(ids.filter((x) => x !== id))} className="rounded-full px-1.5 text-violet-500 hover:bg-violet-100" aria-label="Take it off">✕</button></span>)}
        <button onClick={() => setOpen(!open)} className="rounded-full border border-dashed border-slate-300 px-3 py-1 text-sm text-slate-600">＋ Attach a price book item</button>
      </div>
      {open && (
        <div className="mt-2 rounded-xl border border-slate-200">
          <input autoFocus value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search the price book" className="w-full rounded-t-xl border-b border-slate-200 px-3 py-2.5 text-base outline-none sm:text-sm" />
          <ul className="max-h-64 divide-y divide-slate-100 overflow-y-auto">{found.map((p) => {
            const on = ids.includes(p.id);
            return <li key={p.id}><label className="flex cursor-pointer items-center gap-2 px-3 py-2.5 text-sm hover:bg-slate-50">
              <input type="checkbox" checked={on} onChange={() => save(on ? ids.filter((x) => x !== p.id) : [...ids, p.id])} className="h-5 w-5 accent-violet-700" />
              <span className="min-w-0 flex-1 truncate">{p.name}</span>{p.section && <span className="shrink-0 text-xs text-slate-400">{p.section}</span>}</label></li>;
          })}{!found.length && <li className="px-3 py-2.5 text-sm text-slate-500">No match.</li>}</ul>
        </div>)}
    </div>
  );
}
