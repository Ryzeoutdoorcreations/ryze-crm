"use client";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";

const pad = (n: number) => String(n).padStart(2, "0");
const label = (y: number, m: number, o: Intl.DateTimeFormatOptions) => new Date(Date.UTC(y, m, 15)).toLocaleDateString("en-US", { timeZone: "UTC", ...o });

/** "December ▾" pill at the top of the calendar. Opens a month grid to jump to any day. */
export function MonthPill({ day, today, base }: { day: string; today: string; base: string }) {
  const [open, setOpen] = useState(false);
  const [y0, m0] = day.split("-").map(Number);
  const [ym, setYm] = useState<[number, number]>([y0, m0 - 1]);
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => { setYm([y0, m0 - 1]); }, [y0, m0]);
  useEffect(() => {
    if (!open) return;
    const close = (e: PointerEvent) => { if (box.current && !box.current.contains(e.target as Node)) setOpen(false); };
    document.addEventListener("pointerdown", close);
    return () => document.removeEventListener("pointerdown", close);
  }, [open]);
  const href = (d: string) => `${base}${base.includes("?") ? "&" : "?"}day=${d}`;
  const [y, m] = ym;
  const first = new Date(Date.UTC(y, m, 1)).getUTCDay();
  const len = new Date(Date.UTC(y, m + 1, 0)).getUTCDate();
  const cells = [...Array(first).fill(null), ...Array.from({ length: len }, (_, i) => i + 1)];
  const step = (n: number) => setYm(([yy, mm]) => { const d = new Date(Date.UTC(yy, mm + n, 1)); return [d.getUTCFullYear(), d.getUTCMonth()]; });
  const thisYear = Number(today.slice(0, 4));

  return (
    <div ref={box} className="relative">
      <button type="button" onClick={() => setOpen((o) => !o)} aria-expanded={open}
        className="flex items-center gap-1.5 rounded-full border border-slate-200 bg-white px-4 py-1.5 shadow-sm">
        <span className="text-xl font-bold tracking-tight text-slate-900">{label(y0, m0 - 1, { month: "long" })}{y0 !== thisYear ? ` ${y0}` : ""}</span>
        <svg viewBox="0 0 20 20" className={`h-4 w-4 text-slate-700 transition-transform ${open ? "rotate-180" : ""}`} fill="none" stroke="currentColor" strokeWidth="2"><path d="m5 8 5 5 5-5" strokeLinecap="round" strokeLinejoin="round" /></svg>
      </button>
      {open && (
        <div className="absolute left-0 z-40 mt-2 w-[19rem] rounded-2xl border border-slate-200 bg-white p-3 shadow-xl">
          <div className="mb-2 flex items-center justify-between">
            <button type="button" onClick={() => step(-1)} className="rounded-full p-2 text-slate-600 hover:bg-slate-100" aria-label="Previous month">‹</button>
            <span className="font-semibold text-slate-900">{label(y, m, { month: "long", year: "numeric" })}</span>
            <button type="button" onClick={() => step(1)} className="rounded-full p-2 text-slate-600 hover:bg-slate-100" aria-label="Next month">›</button>
          </div>
          <div className="grid grid-cols-7 text-center text-xs font-medium text-slate-500">{["S", "M", "T", "W", "T", "F", "S"].map((d, i) => <span key={i} className="py-1">{d}</span>)}</div>
          <div className="grid grid-cols-7 text-center text-sm">
            {cells.map((n, i) => {
              if (!n) return <span key={i} />;
              const d = `${y}-${pad(m + 1)}-${pad(n)}`;
              const on = d === day, isToday = d === today;
              return (
                <Link key={i} prefetch={false} href={href(d)} onClick={() => setOpen(false)}
                  className={`mx-auto my-0.5 flex h-9 w-9 items-center justify-center rounded-full ${on ? "bg-violet-700 font-semibold text-white" : isToday ? "font-semibold text-violet-700 hover:bg-slate-100" : "text-slate-800 hover:bg-slate-100"}`}>{n}</Link>
              );
            })}
          </div>
          <Link href={href(today)} onClick={() => setOpen(false)} className="mt-2 block rounded-lg bg-slate-100 py-2 text-center text-sm font-medium text-slate-800">Today</Link>
        </div>
      )}
    </div>
  );
}
