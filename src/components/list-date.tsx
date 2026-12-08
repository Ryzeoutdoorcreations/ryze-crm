"use client";
import { usePathname, useRouter, useSearchParams } from "next/navigation";

/** A date picker for a list page: picking a day puts ?date=YYYY-MM-DD in the address; ✕ clears it. */
export function ListDate({ value, label = "Date" }: { value: string; label?: string }) {
  const router = useRouter(), path = usePathname(), params = useSearchParams();
  const go = (v: string) => {
    const q = new URLSearchParams(params.toString());
    if (v) q.set("date", v); else q.delete("date");
    q.delete("page");
    router.replace(`${path}${q.size ? `?${q}` : ""}`, { scroll: false });
  };
  return (
    <div className="flex shrink-0 items-center gap-1 text-sm text-slate-500">
      <span>{label}</span>
      <input type="date" value={value} onChange={(e) => go(e.target.value)} aria-label={`Pick a ${label.toLowerCase()}`}
        className={`rounded-lg border bg-white px-2 py-1.5 text-sm font-medium text-slate-800 focus:border-violet-500 focus:outline-none ${value ? "border-violet-500" : "border-slate-300"}`} />
      {value && <button type="button" onClick={() => go("")} aria-label="Show all dates" className="rounded-full px-1.5 py-1 text-slate-400 hover:text-slate-700">✕</button>}
    </div>
  );
}
