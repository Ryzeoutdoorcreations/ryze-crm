"use client";
import dynamic from "next/dynamic";
import { useState } from "react";
import { ArButton } from "@/components/ar-button";
import { NONE, SIDE_LABEL, designRows, dropWords, lightKind, postWords, privacyLayout, spotWords, type PergolaDesign } from "@/lib/pergola-design";
import type { Palette } from "./pergola-3d";
import { PergolaPlan } from "./pergola-plan";

const Pergola3D = dynamic(() => import("./pergola-3d").then((m) => m.Pergola3D), { ssr: false,
  loading: () => <div className="grid h-full w-full place-items-center bg-[#dfe9f3] text-sm text-slate-500">Loading 3D…</div> });

/**
 * The saved pergola design, read-only: its picture (tap to turn it in 3D), the selections with color swatches, and for the
 * installer the top-down plan with where each fan and light goes. Used on the customer proposal and the pergola work order.
 */
export function PergolaShowcase({ design, palette, imageUrl, forInstaller = false, brand = "#6d28d9" }: {
  design: PergolaDesign; palette: Palette; imageUrl: string | null; forInstaller?: boolean; brand?: string;
}) {
  const [live, setLive] = useState(!imageUrl);
  const rows = designRows(design);
  const swatch: Record<string, string> = { "Main post color": palette.post, "Rafter color": palette.rafter, "Top cover color": palette.cover, "Ceiling color": palette.ceiling };
  const fanOn = !!design.fan && design.fan !== NONE, puck = lightKind(design.light) === "puck";
  return (
    <div className="space-y-4">
      <div className="relative aspect-[16/10] w-full overflow-hidden rounded-2xl bg-[#dfe9f3]">
        {live ? <Pergola3D design={design} palette={palette} className="h-full w-full" autoSpin={!forInstaller} />
          : <button type="button" onClick={() => setLive(true)} className="group block h-full w-full print:pointer-events-none">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={imageUrl!} alt="3D pergola design" className="h-full w-full object-cover" />
            <span className="absolute bottom-3 left-1/2 -translate-x-1/2 whitespace-nowrap rounded-full px-5 py-2.5 text-sm font-semibold text-white shadow-lg print:hidden" style={{ background: brand }}>↻ Turn it around in 3D</span>
          </button>}
        {live && <p className="pointer-events-none absolute bottom-2 left-3 rounded-full bg-white/80 px-3 py-1 text-xs font-medium text-slate-700 shadow-sm print:hidden">Drag to turn · pinch to zoom</p>}
        {!forInstaller && design.width && design.depth ? (
          <div className="absolute right-2 top-2 print:hidden">
            <ArButton name="Pergola" label="📱 See it in your yard" getModel={async () => (await import("./pergola-3d")).buildPergola(design, palette)}
              className="rounded-full bg-white/95 px-3.5 py-2 text-sm font-semibold text-slate-900 shadow-lg disabled:opacity-60" />
          </div>) : null}
      </div>
      <dl className="grid grid-cols-2 gap-2 sm:grid-cols-3">
        {rows.map((r) => (
          <div key={r.label} className="rounded-xl bg-slate-50 px-3 py-2">
            <dt className="text-xs text-slate-500">{r.label}</dt>
            <dd className="flex items-center gap-2 font-medium text-slate-900">{swatch[r.label] && <span className="h-4 w-4 shrink-0 rounded-full border border-black/10" style={{ background: swatch[r.label] }} />}{r.value}</dd>
          </div>))}
      </dl>
      {forInstaller && (
        <div className="grid gap-3 sm:grid-cols-[minmax(0,1fr)_minmax(0,1fr)] sm:items-start">
          <PergolaPlan design={design} className="w-full rounded-xl border border-slate-200" />
          <ul className="space-y-1 text-sm text-slate-700">
            {postWords(design).map((w, i) => <li key={`p${i}`}>▪️ Post {i + 1}: {w}</li>)}
            {privacyLayout(design).map((w) => <li key={w.side}>🪵 Privacy wall, {SIDE_LABEL[w.side].toLowerCase()}: 2×6 boards left to right, post to post, {dropWords(w, design)}</li>)}
            {fanOn && design.fans.map((s, i) => <li key={`f${i}`}>🌀 Fan {i + 1}: {spotWords(s, design)}</li>)}
            {puck && design.lights.map((s, i) => <li key={`l${i}`}>💡 Light {i + 1}: {spotWords(s, design)}</li>)}
            <li className="pt-1 text-xs text-slate-500">Posts: center of the post from the left end of its beam. Privacy walls: measured down from the bottom of the beam. Fans and lights: from the front-left corner of the roof. Confirm on the site visit.</li>
          </ul>
        </div>
      )}
      {forInstaller && design.notes && <p className="whitespace-pre-wrap rounded-xl bg-amber-50 px-3 py-2 text-sm text-amber-950"><b>Rep&apos;s notes:</b> {design.notes}</p>}
    </div>
  );
}
