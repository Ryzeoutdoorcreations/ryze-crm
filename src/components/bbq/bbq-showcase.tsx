"use client";
import dynamic from "next/dynamic";
import { useState } from "react";
import { ArButton } from "@/components/ar-button";
import { bbqRows, itemWords, swatchBg, type Accessory, type BbqDesign, type BbqPalette } from "@/lib/bbq-design";
import { BbqPlan } from "./bbq-plan";

const Bbq3D = dynamic(() => import("./bbq-3d").then((m) => m.Bbq3D), { ssr: false,
  loading: () => <div className="grid h-full w-full place-items-center bg-[#dfe9f3] text-sm text-slate-500">Loading 3D…</div> });

/**
 * The saved BBQ island / fire pit design, read-only: its picture (tap to turn it in 3D) and the selections. For the crew
 * it adds the top-down plan with every appliance and door numbered and where it goes. Used on the proposal and the job.
 */
export function BbqShowcase({ design, palette, accessories, imageUrl, forCrew = false, brand = "#6d28d9" }: {
  design: BbqDesign; palette: BbqPalette; accessories: Accessory[]; imageUrl: string | null; forCrew?: boolean; brand?: string;
}) {
  const [live, setLive] = useState(!imageUrl);
  const acc = new Map(accessories.map((a) => [a.id, a]));
  const rows = bbqRows(design, acc);
  const swatch: Record<string, string | undefined> = { Countertop: palette.counter, "Stucco color": palette.stucco, "Stacked stone color": swatchBg({ hex: palette.stone, img: palette.stoneImg }) };
  const words = itemWords(design, acc);
  const numbers = new Map(design.items.filter((p) => acc.get(p.productId)?.mount !== "none").map((p, k) => [p.uid, k + 1]));
  return (
    <div className="space-y-4">
      <div className="relative aspect-[16/10] w-full overflow-hidden rounded-2xl bg-[#dfe9f3]">
        {live ? <Bbq3D design={design} palette={palette} accessories={accessories} className="h-full w-full" autoSpin={!forCrew} />
          : <button type="button" onClick={() => setLive(true)} className="group block h-full w-full print:pointer-events-none">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={imageUrl!} alt="3D outdoor kitchen design" className="h-full w-full object-cover" />
            <span className="absolute bottom-3 left-1/2 -translate-x-1/2 whitespace-nowrap rounded-full px-5 py-2.5 text-sm font-semibold text-white shadow-lg print:hidden" style={{ background: brand }}>↻ Turn it around in 3D</span>
          </button>}
        {live && <p className="pointer-events-none absolute bottom-2 left-3 rounded-full bg-white/80 px-3 py-1 text-xs font-medium text-slate-700 shadow-sm print:hidden">Drag to turn · pinch to zoom</p>}
        {!forCrew && (design.islands.length > 0 || design.firepits.length > 0) && (
          <div className="absolute right-2 top-2 print:hidden">
            <ArButton name={design.islands.length ? "BBQ island" : "Fire pit"} label="📱 See it in your yard"
              getModel={async () => { const m = await import("./bbq-3d"); const g = m.build(design, palette, acc, null, false); await m.texturesReady(); return g; }}
              className="rounded-full bg-white/95 px-3.5 py-2 text-sm font-semibold text-slate-900 shadow-lg disabled:opacity-60" />
          </div>)}
      </div>
      <dl className="grid grid-cols-2 gap-2 sm:grid-cols-3">
        {rows.map((r) => (
          <div key={r.label} className="rounded-xl bg-slate-50 px-3 py-2">
            <dt className="text-xs text-slate-500">{r.label}</dt>
            <dd className="flex items-center gap-2 font-medium text-slate-900">{swatch[r.label] && <span className="h-4 w-4 shrink-0 rounded-full border border-black/10" style={{ background: swatch[r.label] }} />}{r.value}</dd>
          </div>))}
      </dl>
      {forCrew && (
        <div className="grid gap-3 sm:grid-cols-[minmax(0,1fr)_minmax(0,1fr)] sm:items-start">
          <BbqPlan design={design} accessories={accessories} numbers={numbers} className="aspect-[4/3] w-full rounded-xl border border-slate-200" />
          <ul className="space-y-1 text-sm text-slate-700">
            {words.map((w) => <li key={w.uid}>{numbers.get(w.uid) ? <b>{numbers.get(w.uid)}. </b> : "➕ "}{w.text}</li>)}
            <li className="pt-1 text-xs text-slate-500">Measured to the center of each item, from the left end of that side as you stand facing it (for the leg of an L, from the inside corner). Stacked stone sides are the thick brown lines on the plan. Confirm on site.</li>
          </ul>
        </div>
      )}
      {forCrew && design.notes && <p className="whitespace-pre-wrap rounded-xl bg-amber-50 px-3 py-2 text-sm text-amber-950"><b>Rep&apos;s notes:</b> {design.notes}</p>}
    </div>
  );
}
