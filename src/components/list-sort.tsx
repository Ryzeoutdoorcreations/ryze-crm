"use client";
import { usePathname, useRouter, useSearchParams } from "next/navigation";

/**
 * A small "Sort" picker for a list page. The choice goes in the page address (?sort=) and is also saved in a cookie,
 * so the list opens the same way next time on this device.
 */
export function ListSort({ value, options, cookie }: { value: string; options: [string, string][]; cookie: string }) {
  const router = useRouter(), path = usePathname(), params = useSearchParams();
  const pick = (v: string) => {
    document.cookie = `${cookie}=${encodeURIComponent(v)}; path=/; max-age=${60 * 60 * 24 * 365}; samesite=lax`;
    const q = new URLSearchParams(params.toString());
    q.set("sort", v);
    q.delete("page");
    router.replace(`${path}?${q}`, { scroll: false });
  };
  return (
    <label className="flex shrink-0 items-center gap-1.5 text-sm text-slate-500">
      <span>Sort</span>
      <select value={value} onChange={(e) => pick(e.target.value)} aria-label="Sort by"
        className="rounded-lg border border-slate-300 bg-white py-1.5 pl-2 pr-7 text-sm font-medium text-slate-800 focus:border-violet-500 focus:outline-none">
        {options.map(([k, label]) => <option key={k} value={k}>{label}</option>)}
      </select>
    </label>
  );
}
