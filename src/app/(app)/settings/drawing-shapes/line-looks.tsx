"use client";
import { brickCss } from "@/components/site-drawing/brick-line";
import { useState, useTransition } from "react";
import { saveLineLook } from "@/app/(app)/drawings/actions";
import { dashArray, LINE_COLORS, type LineLook } from "@/lib/site-drawing";

/** Line looks per price book item: the colour and dashes a rep's first line with that item starts with. Saved straight away. */
export function LineLooks({ products, initial }: { products: { id: string; name: string; section: string | null }[]; initial: Record<string, LineLook> }) {
  const [looks, setLooks] = useState<Record<string, LineLook | null>>(initial);
  const [q, setQ] = useState("");
  const [, start] = useTransition();
  const set = (id: string, patch: LineLook) => {
    const cur = looks[id] ?? {}, next = { color: cur.color ?? null, dash: cur.dash ?? null, ...patch };
    const look = next.color || next.dash ? next : null;
    setLooks({ ...looks, [id]: look });
    start(async () => { await saveLineLook(id, look); });
  };
  const s = q.trim().toLowerCase();
  const list = products.filter((p) => !s || `${p.name} ${p.section ?? ""}`.toLowerCase().includes(s));
  return (
    <div className="space-y-2">
      <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search items" type="search" className="w-full rounded-lg border border-slate-300 px-3 py-2.5 text-base sm:text-sm" />
      <ul className="divide-y divide-slate-100 rounded-2xl border border-slate-200 bg-white">{list.map((p) => {
        const l = looks[p.id], col = l?.color ?? "#94a3b8";
        return (
          <li key={p.id} className="flex flex-wrap items-center gap-3 px-4 py-3" data-testid="line-look">
            <div className="min-w-[10rem] flex-1"><p className="text-sm font-semibold text-slate-900">{p.name}</p>
              {l?.dash === "brick" ? <span className="mt-1 block h-2.5 w-[114px]" style={brickCss(l?.color ?? "#9a3412")} aria-hidden /> : <svg width="120" height="12" className="mt-1" aria-hidden><line x1="3" y1="6" x2="117" y2="6" stroke={col} strokeWidth="4" strokeLinecap={l?.dash === "dotted" ? "round" : "butt"} strokeDasharray={dashArray(l?.dash ?? null, 4)?.join(" ")} /></svg>}</div>
            <div className="flex rounded-lg bg-slate-100 p-0.5 text-xs font-semibold">
              {([[null, "Solid"], ["dashed", "Dashed"], ["dotted", "Dotted"], ["brick", "Pavers"]] as const).map(([d, n]) => (
                <button key={n} onClick={() => set(p.id, { dash: d })} aria-pressed={(l?.dash ?? null) === d} className={`rounded-md px-2.5 py-1.5 ${(l?.dash ?? null) === d ? "bg-white text-slate-900 shadow" : "text-slate-500"}`}>{n}</button>))}
            </div>
            <div className="flex items-center gap-1.5">
              {LINE_COLORS.map((c) => <button key={c.key} onClick={() => set(p.id, { color: c.color })} aria-label={`${p.name}: ${c.label}`} title={c.label} aria-pressed={l?.color === c.color}
                className={`h-7 w-7 rounded-full ring-offset-2 ${l?.color === c.color ? "ring-[3px] ring-slate-900" : "ring-1 ring-slate-300"}`} style={{ background: c.color }} />)}
              <button onClick={() => set(p.id, { color: null })} className={`h-7 rounded-full px-2 text-[11px] font-semibold ${!l?.color ? "bg-slate-900 text-white" : "bg-slate-100 text-slate-600"}`}>Auto</button>
            </div>
          </li>);
      })}{!list.length && <li className="px-4 py-3 text-sm text-slate-500">No match.</li>}</ul>
    </div>
  );
}
