"use client";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";

export type PlusOption = { key: string; label: string; hint: string; href: string; icon: "appt" | "follow" | "task" | "event" | "off" | "lead"; tone: string };

const ICONS: Record<PlusOption["icon"], React.ReactNode> = {
  appt: <><rect x="3.5" y="5" width="17" height="15" rx="2.5" /><path d="M3.5 10h17M8 3v4M16 3v4" /><circle cx="12" cy="15" r="2" /></>,
  follow: <><path d="M5 4.5h3.2l1.6 4-2 1.3a11 11 0 0 0 5.4 5.4l1.3-2 4 1.6v3.2a2 2 0 0 1-2.2 2A16.5 16.5 0 0 1 3 6.7a2 2 0 0 1 2-2.2Z" /><path d="M15 3.5a5.5 5.5 0 0 1 5.5 5.5" /></>,
  task: <><rect x="4" y="4" width="16" height="16" rx="3" /><path d="m8.5 12 2.5 2.5 4.5-5" /></>,
  event: <><path d="M12 3.5l2.6 5.3 5.9.9-4.3 4.1 1 5.8L12 16.8l-5.2 2.8 1-5.8-4.3-4.1 5.9-.9z" /></>,
  off: <><path d="M4 20c2-5 5.5-7.5 8-7.5S18 15 20 20" /><path d="M12 12.5V6" /><path d="M12 6c-3 0-5.5 1.6-6.5 4 2-.8 4.2-.8 6.5 0 2.3-.8 4.5-.8 6.5 0-1-2.4-3.5-4-6.5-4Z" /></>,
  lead: <><circle cx="10" cy="8" r="3.5" /><path d="M3.5 20c.8-3.6 3.4-5.5 6.5-5.5s5.7 1.9 6.5 5.5M18 8v6M15 11h6" /></>,
};

/** The Calendar's floating +: what do you want to put on the calendar? A bottom sheet on phones, a menu above the button on bigger screens. */
export function PlusMenu({ options, footer }: { options: PlusOption[]; footer?: PlusOption }) {
  const [open, setOpen] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const close = (e: PointerEvent) => { if (box.current && !box.current.contains(e.target as Node)) setOpen(false); };
    const esc = (e: KeyboardEvent) => { if (e.key === "Escape") setOpen(false); };
    document.addEventListener("pointerdown", close); document.addEventListener("keydown", esc);
    return () => { document.removeEventListener("pointerdown", close); document.removeEventListener("keydown", esc); };
  }, [open]);
  const row = (o: PlusOption, small = false) => (
    <Link key={o.key} href={o.href} onClick={() => setOpen(false)} className={`flex items-center gap-3 rounded-xl px-3 ${small ? "py-2" : "py-3"} hover:bg-slate-50`}>
      <span className={`flex ${small ? "h-9 w-9" : "h-11 w-11"} shrink-0 items-center justify-center rounded-full ${o.tone}`}>
        <svg viewBox="0 0 24 24" className="h-6 w-6" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round">{ICONS[o.icon]}</svg>
      </span>
      <span className="min-w-0">
        <span className={`block font-semibold text-slate-900 ${small ? "text-sm" : ""}`}>{o.label}</span>
        <span className="block text-sm text-slate-500">{o.hint}</span>
      </span>
    </Link>
  );
  return (
    <div ref={box} className={`fixed right-4 md:right-8 ${open ? "z-50" : "z-30"}`} style={{ bottom: "calc(5.5rem + env(safe-area-inset-bottom))" }}>
      {open && (
        <>
          <div className="fixed inset-0 z-40 bg-black/30 md:hidden" onClick={() => setOpen(false)} />
          <div role="menu" className="fixed inset-x-0 bottom-0 z-50 rounded-t-2xl border-t border-slate-200 bg-white p-3 pb-[calc(1.25rem+env(safe-area-inset-bottom))] shadow-2xl
            md:absolute md:inset-x-auto md:bottom-20 md:right-0 md:w-80 md:rounded-2xl md:border md:pb-3">
            <div className="mx-auto mb-2 h-1.5 w-10 rounded-full bg-slate-200 md:hidden" />
            <p className="px-3 pb-1 pt-1 text-lg font-semibold text-slate-900">Add to the calendar</p>
            <div>{options.map((o) => row(o))}</div>
            {footer && <div className="mt-1 border-t border-slate-100 pt-1">{row(footer, true)}</div>}
          </div>
        </>
      )}
      <button type="button" onClick={() => setOpen((o) => !o)} aria-label={open ? "Close" : "Add to the calendar"} aria-expanded={open}
        className={`relative z-50 ${open ? "hidden md:flex" : "flex"} h-16 w-16 items-center justify-center rounded-full bg-violet-700 text-white shadow-xl hover:bg-violet-800`}>
        <svg viewBox="0 0 24 24" className={`h-8 w-8 transition-transform ${open ? "rotate-45" : ""}`} fill="none" stroke="currentColor" strokeWidth="2.25" strokeLinecap="round"><path d="M12 5v14M5 12h14" /></svg>
      </button>
    </div>
  );
}
