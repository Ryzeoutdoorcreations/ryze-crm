"use client";
import { useState } from "react";

type Item = { id: string; video: boolean; caption: string | null; v: number };

/** The customer photo page grid with a full-screen viewer. */
export function PublicGallery({ token, groups, base }: { token: string; groups: { title: string; items: Item[] }[]; base?: string }) {
  const all = groups.flatMap((g) => g.items);
  const [open, setOpen] = useState<number | null>(null);
  const url = (p: Item, thumb = false) => `${base ?? `/api/public/photos/${token}`}/${p.id}?v=${p.v}${thumb ? "&thumb=1" : ""}`;
  const cur = open !== null ? all[open] : null;
  return (
    <div className="mt-6 space-y-8">
      {groups.map((g) => (
        <section key={g.title}>
          <h2 className="mb-2 text-lg font-semibold text-slate-900">{g.title}</h2>
          <ul className="grid grid-cols-2 gap-2 sm:grid-cols-3">
            {g.items.map((p) => (
              <li key={p.id}><button type="button" onClick={() => setOpen(all.indexOf(p))} className="relative block aspect-[4/3] w-full overflow-hidden rounded-xl bg-slate-200">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={url(p, true)} alt={p.caption ?? g.title} loading="lazy" className="h-full w-full object-cover" />
                {p.video && <span className="absolute inset-0 grid place-items-center"><span className="grid h-12 w-12 place-items-center rounded-full bg-black/55 text-white">▶</span></span>}
                {p.caption && <span className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/60 to-transparent px-2 pb-1.5 pt-4 text-left text-xs text-white">{p.caption}</span>}
              </button></li>))}
          </ul>
        </section>
      ))}
      {cur && (
        <div className="fixed inset-0 z-50 flex flex-col bg-black" role="dialog" aria-modal="true">
          <div className="flex items-center px-4 pt-[max(0.75rem,env(safe-area-inset-top))] pb-2 text-sm text-white">
            <span className="text-white/70">{open! + 1} / {all.length}</span>
            <button type="button" onClick={() => setOpen(null)} aria-label="Close" className="ml-auto grid h-10 w-10 place-items-center rounded-full bg-white/15">✕</button>
          </div>
          <div className="relative flex flex-1 min-h-0 items-center justify-center">
            {cur.video ? <video key={cur.id} src={url(cur)} poster={url(cur, true)} controls playsInline className="max-h-full max-w-full" />
              // eslint-disable-next-line @next/next/no-img-element
              : <img src={url(cur)} alt={cur.caption ?? "Project photo"} className="max-h-full max-w-full object-contain" />}
            {open! > 0 && <button type="button" onClick={() => setOpen(open! - 1)} aria-label="Previous" className="absolute left-2 grid h-11 w-11 place-items-center rounded-full bg-white/15 text-2xl text-white">‹</button>}
            {open! < all.length - 1 && <button type="button" onClick={() => setOpen(open! + 1)} aria-label="Next" className="absolute right-2 grid h-11 w-11 place-items-center rounded-full bg-white/15 text-2xl text-white">›</button>}
          </div>
          {cur.caption && <p className="px-4 pt-2 pb-[max(0.75rem,env(safe-area-inset-bottom))] text-center text-sm text-white">{cur.caption}</p>}
        </div>
      )}
    </div>
  );
}
