"use client";
import { useEffect, useRef, useState } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";

/** "Reps" dropdown: tick any mix of reps (and "No rep yet"); nothing ticked means everyone. Saved in ?reps=a,b */
export function RepPicker({ reps, selected }: { reps: { id: string; name: string; color: string }[]; selected: string[] }) {
  const router = useRouter(), path = usePathname(), params = useSearchParams();
  const [open, setOpen] = useState(false);
  const [picked, setPicked] = useState<string[]>(selected);
  const box = useRef<HTMLDivElement>(null);
  const key = selected.join(",");
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(() => setPicked(selected), [key]);
  useEffect(() => {
    const close = (e: MouseEvent) => { if (open && box.current && !box.current.contains(e.target as Node)) setOpen(false); };
    document.addEventListener("mousedown", close);
    return () => document.removeEventListener("mousedown", close);
  }, [open]);

  const options = [{ id: "none", name: "No rep yet", color: "#64748b" }, ...reps];
  const apply = (ids: string[]) => {
    const q = new URLSearchParams(params.toString());
    q.delete("rep");
    if (ids.length && ids.length < options.length) q.set("reps", ids.join(",")); else q.delete("reps");
    if (path === "/schedule") q.set("f", "1"); // calendar: the URL now wins over the remembered reps
    setOpen(false);
    router.push(`${path}?${q}`);
  };
  const toggle = (id: string) => setPicked((p) => (p.includes(id) ? p.filter((x) => x !== id) : [...p, id]));
  const label = !selected.length ? "All reps"
    : selected.length === 1 ? options.find((o) => o.id === selected[0])?.name ?? "1 rep" : `${selected.length} selected`;

  return (
    <div ref={box} className="relative">
      <button type="button" onClick={() => setOpen((o) => !o)} className="flex items-center gap-2 rounded-md border border-slate-300 bg-white px-3 py-1.5 text-sm">
        <span className="text-slate-500">Reps:</span> <span className="font-medium text-slate-900">{label}</span>
        <span className="flex -space-x-1">{(selected.length ? options.filter((o) => selected.includes(o.id)) : []).slice(0, 5).map((o) => <span key={o.id} className="w-2.5 h-2.5 rounded-full ring-1 ring-white" style={{ background: o.color }} />)}</span>
        <span className="text-slate-400">▾</span>
      </button>
      {open && (
        <div className="absolute z-30 mt-1 w-64 rounded-lg border border-slate-200 bg-white p-2 shadow-lg">
          <label className="flex items-center gap-2 rounded px-2 py-1.5 text-sm font-medium hover:bg-slate-50 cursor-pointer">
            <input type="checkbox" checked={!picked.length || picked.length === options.length} onChange={() => setPicked([])} className="h-4 w-4 accent-violet-700" />
            All reps
          </label>
          <div className="my-1 border-t border-slate-100" />
          <div className="max-h-72 overflow-y-auto">
            {options.map((o) => (
              <label key={o.id} className="flex items-center gap-2 rounded px-2 py-1.5 text-sm hover:bg-slate-50 cursor-pointer">
                <input type="checkbox" checked={picked.includes(o.id)} onChange={() => toggle(o.id)} className="h-4 w-4 accent-violet-700" />
                <span className="w-2.5 h-2.5 rounded-full" style={{ background: o.color }} />{o.name}
              </label>
            ))}
          </div>
          <div className="mt-2 flex gap-2">
            <button type="button" onClick={() => apply(picked)} className="flex-1 rounded-md bg-violet-700 py-1.5 text-sm font-medium text-white">Show</button>
            <button type="button" onClick={() => setOpen(false)} className="rounded-md border border-slate-300 px-3 py-1.5 text-sm">Cancel</button>
          </div>
        </div>
      )}
    </div>
  );
}
