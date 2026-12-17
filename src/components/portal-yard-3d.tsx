"use client";
/** View in 3D for the customer portal's My Design tab: the rep's yard model, view only (nothing the customer does is saved). */
import dynamic from "next/dynamic";
import { useMemo, useState } from "react";
import { LIB_OBJECTS } from "@/lib/shape-library";
import type { DrawingData, DrawSymbol } from "@/lib/site-drawing";
import type { YardDesigns, YardProduct } from "@/components/site-drawing/yard-3d";

const Yard3DView = dynamic(() => import("@/components/site-drawing/yard-3d").then((m) => m.Yard3DView), { ssr: false,
  loading: () => <div className="fixed inset-0 z-50 grid place-items-center bg-white text-slate-600">Loading 3D…</div> });

export function PortalYard3D({ data, products, symbols, designs }: { data: DrawingData; products: YardProduct[]; symbols: DrawSymbol[]; designs: YardDesigns }) {
  const [open, setOpen] = useState(false);
  const byId = useMemo(() => new Map(products.map((p) => [p.id, p])), [products]);
  const sym = useMemo(() => new Map([...LIB_OBJECTS, ...symbols].map((x) => [x.id, x as DrawSymbol])), [symbols]);
  return (<>
    <button type="button" onClick={() => setOpen(true)} className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-violet-700 px-5 py-3 text-base font-semibold text-white active:bg-violet-800 sm:w-auto">
      ↻ View in 3D</button>
    {open && <Yard3DView data={data} products={byId} symbols={sym} designs={designs} canEdit={false} backLabel="My Design" onModels={() => {}} onClose={() => setOpen(false)} />}
  </>);
}
