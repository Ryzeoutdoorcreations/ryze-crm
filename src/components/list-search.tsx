"use client";
import { useEffect, useRef, useState } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";

/** Search box that filters the list as you type (no Search button), keeping the chosen filter chip. */
export function ListSearch({ value, placeholder }: { value: string; placeholder: string }) {
  const router = useRouter(), path = usePathname(), params = useSearchParams();
  const [text, setText] = useState(value);
  const first = useRef(true);
  useEffect(() => {
    if (first.current) { first.current = false; return; }
    const t = setTimeout(() => {
      const q = new URLSearchParams(params.toString());
      if (text.trim()) q.set("q", text.trim()); else q.delete("q");
      q.delete("page");
      router.replace(`${path}${q.size ? `?${q}` : ""}`, { scroll: false });
    }, 300);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [text]);
  return (
    <form role="search" onSubmit={(e) => { e.preventDefault(); (document.activeElement as HTMLElement | null)?.blur(); }}
      className="flex items-center gap-3 rounded-xl border border-slate-300 bg-white px-4 focus-within:border-violet-500 focus-within:ring-2 focus-within:ring-violet-100">
      <svg viewBox="0 0 24 24" className="h-5 w-5 shrink-0 text-slate-400" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" aria-hidden><circle cx="11" cy="11" r="7" /><path d="m20 20-3.5-3.5" /></svg>
      <input type="search" value={text} onChange={(e) => setText(e.target.value)} placeholder={placeholder} enterKeyHint="search"
        className="min-w-0 flex-1 bg-transparent py-3 text-base text-slate-900 placeholder:text-slate-400 focus:outline-none" />
      {text && <button type="button" onClick={() => setText("")} aria-label="Clear search" className="rounded-full p-1 text-slate-400 hover:text-slate-700">✕</button>}
    </form>
  );
}
