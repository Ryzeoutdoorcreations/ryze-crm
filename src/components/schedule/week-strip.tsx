"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useRef } from "react";

export type StripDay = { day: string; letter: string; n: number; href: string; count: number };

/** S M T W T F S row with the picked day circled. Swipe sideways (or use the arrows) for the next or previous week. */
export function WeekStrip({ days, selected, today, prevHref, nextHref }: { days: StripDay[]; selected: string; today: string; prevHref: string; nextHref: string }) {
  const router = useRouter();
  const touch = useRef<{ x: number; y: number } | null>(null);
  const arrow = "hidden md:flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-xl text-slate-500 hover:bg-slate-100";
  return (
    <div className="flex items-center gap-1 select-none"
      onTouchStart={(e) => { touch.current = { x: e.touches[0].clientX, y: e.touches[0].clientY }; }}
      onTouchEnd={(e) => {
        const t = touch.current; touch.current = null;
        if (!t) return;
        const dx = e.changedTouches[0].clientX - t.x, dy = e.changedTouches[0].clientY - t.y;
        if (Math.abs(dx) > 50 && Math.abs(dx) > Math.abs(dy) * 1.5) router.push(dx < 0 ? nextHref : prevHref);
      }}>
      <Link href={prevHref} className={arrow} aria-label="Previous week">‹</Link>
      <div className="grid flex-1 grid-cols-7">
        {days.map((d) => {
          const on = d.day === selected, isToday = d.day === today;
          return (
            <Link key={d.day} prefetch={false} href={d.href} className="flex flex-col items-center py-0.5" aria-current={on ? "date" : undefined}>
              <span className={`text-[11px] leading-4 ${isToday && !on ? "font-semibold text-violet-700" : "text-slate-500"}`}>{d.letter}</span>
              <span className={`relative flex h-8 w-8 items-center justify-center rounded-full text-base font-semibold ${on ? "bg-violet-700 text-white" : isToday ? "text-violet-700" : "text-slate-800"}`}>{d.n}</span>
              {/* booked-day dot tucked under the number so the strip stays one slim row */}
              <span className={`-mt-0.5 h-1 w-1 rounded-full ${d.count ? (on ? "bg-violet-700" : "bg-slate-400") : "bg-transparent"}`} />
            </Link>
          );
        })}
      </div>
      <Link href={nextHref} className={arrow} aria-label="Next week">›</Link>
    </div>
  );
}
