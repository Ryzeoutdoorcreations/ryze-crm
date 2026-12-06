import Link from "next/link";
import type { ReactNode } from "react";

export const azDate = (d: Date) => d.toLocaleDateString("en-US", { timeZone: "America/Phoenix", month: "short", day: "numeric", year: "numeric" });

export function Bar({ pct, tone = "bg-emerald-500" }: { pct: number; tone?: string }) {
  return <div className="h-2 overflow-hidden rounded-full bg-slate-100"><div className={`h-full rounded-full ${tone}`} style={{ width: `${Math.max(0, Math.min(100, pct))}%` }} /></div>;
}

/** "Overdue", "Due Dec 12", "✓ Certified" chip. */
export function DueChip({ dueAt, done }: { dueAt: Date | null; done: boolean }) {
  if (done) return <span className="rounded-full bg-emerald-100 px-2 py-0.5 text-xs font-semibold text-emerald-800">✓ Done</span>;
  if (!dueAt) return null;
  const days = Math.ceil((dueAt.getTime() - Date.now()) / 86_400_000);
  if (days < 0) return <span className="rounded-full bg-rose-100 px-2 py-0.5 text-xs font-semibold text-rose-800">Overdue</span>;
  return <span className={`rounded-full px-2 py-0.5 text-xs font-semibold ${days <= 3 ? "bg-amber-100 text-amber-800" : "bg-slate-100 text-slate-600"}`}>Due {days === 0 ? "today" : azDate(dueAt).replace(/, \d{4}$/, "")}</span>;
}

export function CourseCard({ href, emoji, title, sub, pct, color, chip, meta }: { href: string; emoji: string; title: string; sub: string; pct: number | null; color: string; chip?: ReactNode; meta?: string }) {
  return (
    <Link href={href} className="group flex flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm transition active:scale-[0.99]">
      <div className="flex h-20 items-center justify-between px-4" style={{ background: `linear-gradient(135deg, ${color}, ${color}cc 60%, #0f172a)` }}>
        <span className="text-4xl drop-shadow" aria-hidden>{emoji}</span>
        {chip}
      </div>
      <div className="flex flex-1 flex-col gap-1 p-4">
        <span className="font-semibold leading-snug text-slate-900">{title}</span>
        <span className="line-clamp-2 text-sm text-slate-500">{sub}</span>
        {pct !== null && <div className="mt-auto pt-2"><Bar pct={pct} /><span className="mt-1 block text-xs text-slate-500">{pct}% complete{meta ? ` · ${meta}` : ""}</span></div>}
      </div>
    </Link>
  );
}

export function PendingBadge() {
  return <span className="rounded-full bg-amber-100 px-2 py-0.5 text-[11px] font-bold uppercase tracking-wide text-amber-800">Pending approval</span>;
}
