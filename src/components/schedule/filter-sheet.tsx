"use client";
import { useEffect, useRef, useState } from "react";

/** The sliders button. Opens the calendar filters: a bottom sheet on phones, a dropdown on bigger screens. */
export function FilterSheet({ active, children }: { active: boolean; children: React.ReactNode }) {
  const [open, setOpen] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const close = (e: PointerEvent) => {
      const t = e.target as HTMLElement;
      if (box.current && !box.current.contains(t) && !t.closest("[data-sheet-keep]")) setOpen(false);
    };
    document.addEventListener("pointerdown", close);
    return () => document.removeEventListener("pointerdown", close);
  }, [open]);
  return (
    <div ref={box} className="relative">
      <button type="button" onClick={() => setOpen((o) => !o)} aria-label="Filters" aria-expanded={open}
        className="relative flex h-9 w-9 items-center justify-center rounded-full text-slate-800 hover:bg-slate-100">
        <svg viewBox="0 0 24 24" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
          <path d="M4 7h10M18 7h2M4 17h4M12 17h8" /><circle cx="16" cy="7" r="2" /><circle cx="10" cy="17" r="2" />
        </svg>
        {active && <span className="absolute right-1.5 top-1.5 h-2.5 w-2.5 rounded-full bg-violet-600 ring-2 ring-white" />}
      </button>
      {open && (
        <>
          <div className="fixed inset-0 z-40 bg-black/30 md:hidden" onClick={() => setOpen(false)} />
          <div className="fixed inset-x-0 bottom-0 z-50 max-h-[80dvh] overflow-y-auto rounded-t-2xl border-t border-slate-200 bg-white p-4 pb-[calc(1.5rem+env(safe-area-inset-bottom))] shadow-2xl
            md:absolute md:inset-x-auto md:bottom-auto md:right-0 md:mt-2 md:w-80 md:rounded-2xl md:border md:pb-4">
            <div className="mx-auto mb-3 h-1.5 w-10 rounded-full bg-slate-200 md:hidden" />
            <div className="mb-3 flex items-center justify-between">
              <p className="text-lg font-semibold text-slate-900">Filters</p>
              <button type="button" onClick={() => setOpen(false)} className="rounded-full px-3 py-1 text-sm font-medium text-violet-700 hover:bg-violet-50">Done</button>
            </div>
            <div className="space-y-3">{children}</div>
          </div>
        </>
      )}
    </div>
  );
}
