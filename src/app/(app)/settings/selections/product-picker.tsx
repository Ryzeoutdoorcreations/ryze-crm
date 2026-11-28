"use client";
import { useState } from "react";

/** Searchable checklist of price book items; submits every ticked item so the group is offered with exactly those. */
export function ProductPicker({ groupId, products, linked, action }: {
  groupId: string; products: { id: string; name: string; section: string | null }[]; linked: string[]; action: (f: FormData) => Promise<void>;
}) {
  const [q, setQ] = useState("");
  const [on, setOn] = useState(() => new Set(linked));
  const needle = q.trim().toLowerCase();
  const shown = needle ? products.filter((p) => `${p.name} ${p.section ?? ""}`.toLowerCase().includes(needle)) : products;
  const toggle = (id: string, v: boolean) => setOn((s) => { const n = new Set(s); if (v) n.add(id); else n.delete(id); return n; });
  return (
    <form action={action} className="space-y-2 rounded-lg border border-slate-200 p-3">
      <input type="hidden" name="groupId" value={groupId} />
      {[...on].map((id) => <input key={id} type="hidden" name="productId" value={id} />)}
      <div className="flex flex-wrap items-center gap-2">
        <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search items to link…" className="w-64 rounded-md border border-slate-300 px-2 py-1.5 text-sm" />
        <button type="button" onClick={() => shown.forEach((p) => toggle(p.id, true))} className="text-xs text-violet-700 underline">Tick all shown</button>
        <button type="button" onClick={() => shown.forEach((p) => toggle(p.id, false))} className="text-xs text-slate-500 underline">Untick all shown</button>
        <span className="text-xs text-slate-500">{on.size} ticked</span>
        <button className="ml-auto rounded-md bg-violet-700 px-3 py-1.5 text-sm font-medium text-white">Save links</button>
      </div>
      <div className="grid max-h-64 gap-x-4 overflow-y-auto sm:grid-cols-2">
        {shown.map((p) => (
          <label key={p.id} className="flex items-center gap-2 py-0.5 text-sm text-slate-700">
            <input type="checkbox" checked={on.has(p.id)} onChange={(e) => toggle(p.id, e.target.checked)} />
            <span className="truncate">{p.name}</span>{p.section && <span className="shrink-0 text-xs text-slate-400">{p.section}</span>}
          </label>
        ))}
        {!shown.length && <p className="text-sm text-slate-500">No items match.</p>}
      </div>
    </form>
  );
}
