"use client";
import { usePathname, useRouter, useSearchParams } from "next/navigation";

/** A dropdown that sets one URL parameter (e.g. ?show=unassigned); the first option clears it. */
export function ParamSelect({ name, label, value, options }: { name: string; label: string; value: string; options: [string, string][] }) {
  const router = useRouter(), path = usePathname(), params = useSearchParams();
  return (
    <label className="flex items-center gap-2 rounded-md border border-slate-300 bg-white px-3 py-1.5 text-sm">
      <span className="text-slate-500">{label}:</span>
      <select value={value} onChange={(e) => {
        const q = new URLSearchParams(params.toString());
        if (e.target.value) q.set(name, e.target.value); else q.delete(name); q.delete("page");
        if (path === "/schedule") q.set("f", "1"); // calendar: the URL now wins over the remembered filters
        router.push(`${path}?${q}`);
      }} className="bg-transparent font-medium text-slate-900 focus:outline-none">
        {options.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
      </select>
    </label>
  );
}
