"use client";
import { useState, useTransition } from "react";
import { setLibraryHidden, setSymbolLibrary } from "@/app/(app)/drawings/actions";
import { LIB_GROUPS, LIB_OBJECTS, LIB_OUTLINES, libOutlinePts } from "@/lib/shape-library";
import { ShapeThumb } from "@/components/site-drawing/shape-thumb";

/** One of Ryze's own shapes in the Shapes library (David 2026-12-10): in or out, its group, one piece or outlines to fill. */
export function SymbolLibrary({ id, group, hidden, asOutlines, groups }: { id: string; group: string | null; hidden: boolean; asOutlines: boolean; groups: string[] }) {
  const [v, setV] = useState({ group: group ?? "", hidden, asOutlines });
  const [saving, start] = useTransition();
  const save = (patch: Partial<typeof v>) => { const next = { ...v, ...patch }; setV(next); start(async () => { await setSymbolLibrary(id, { group: next.group, hideInLibrary: next.hidden, asOutlines: next.asOutlines }); }); };
  return (
    <div className="space-y-2 rounded-xl bg-slate-50 p-3">
      <label className="flex items-center gap-2 text-sm font-medium text-slate-800">
        <input type="checkbox" checked={!v.hidden} onChange={(e) => save({ hidden: !e.target.checked })} className="h-5 w-5 accent-violet-700" />
        In the Shapes library {saving && <span className="text-xs font-normal text-slate-400">(saving…)</span>}</label>
      {!v.hidden && <div className="grid gap-2 sm:grid-cols-2">
        <label className="block text-xs font-medium text-slate-600">Group
          <input value={v.group} onChange={(e) => setV({ ...v, group: e.target.value })} onBlur={() => save({})} list={`lib-groups-${id}`} placeholder="Ryze shapes"
            className="mt-1 block w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-base sm:text-sm" />
          <datalist id={`lib-groups-${id}`}>{[...new Set(["Ryze shapes", ...groups, ...LIB_GROUPS])].map((g) => <option key={g} value={g} />)}</datalist></label>
        <label className="block text-xs font-medium text-slate-600">Goes on the drawing as
          <select value={v.asOutlines ? "outlines" : "piece"} onChange={(e) => save({ asOutlines: e.target.value === "outlines" })} className="mt-1 block w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-base sm:text-sm">
            <option value="piece">One piece (move and turn it)</option>
            <option value="outlines">Outlines the rep fills (a standard layout)</option>
          </select></label>
      </div>}
    </div>);
}

/** The built-in shapes: tap one to take it out of (or put it back in) the library. */
export function BuiltInLibrary({ hidden }: { hidden: string[] }) {
  const [off, setOff] = useState(hidden);
  const [saving, start] = useTransition();
  const flip = (k: string) => { const next = off.includes(k) ? off.filter((x) => x !== k) : [...off, k]; setOff(next); start(async () => { await setLibraryHidden(next); }); };
  const all = [
    ...LIB_OUTLINES.map((o) => ({ key: o.key, name: o.name, group: o.group, thumb: <ShapeThumb outline={libOutlinePts(o, o.w, o.h)} water={o.category === "cutout"} className="h-14 w-14" /> })),
    ...LIB_OBJECTS.map((o) => ({ key: o.id, name: o.name, group: o.group, thumb: <ShapeThumb sym={o} className="h-14 w-14" /> })),
  ];
  return (
    <div className="space-y-3">
      <p className="text-xs text-slate-500">{all.length - off.length} of {all.length} showing{saving ? " · saving…" : ""}. Tap a shape to take it out of the library; tap again to put it back.</p>
      {LIB_GROUPS.map((g) => (
        <section key={g} className="rounded-2xl border border-slate-200 bg-white p-3">
          <h3 className="text-sm font-semibold text-slate-800">{g}</h3>
          <div className="mt-2 grid grid-cols-3 gap-2 sm:grid-cols-5 md:grid-cols-6">{all.filter((x) => x.group === g).map((x) => {
            const out = off.includes(x.key);
            return <button key={x.key} type="button" onClick={() => flip(x.key)} aria-pressed={!out} data-testid="builtin-shape"
              className={`flex flex-col items-center gap-1 rounded-xl p-1.5 text-center text-xs ${out ? "opacity-40" : "hover:bg-slate-50"}`}>
              {x.thumb}<span className="line-clamp-2 leading-tight text-slate-700">{x.name}</span>
              <span className={`text-[10.5px] font-semibold ${out ? "text-red-600" : "text-emerald-700"}`}>{out ? "Hidden" : "Showing"}</span></button>;
          })}</div>
        </section>))}
    </div>);
}
