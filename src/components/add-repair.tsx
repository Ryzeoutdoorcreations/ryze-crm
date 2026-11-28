"use client";
import { useEffect, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { addRepairAction, searchCustomersAction } from "@/app/(app)/production/actions";

type Hit = { id: string; name: string; where: string };

/** "Add repair": find a client, describe the repair, and it lands in the Repairs column. */
export function AddRepair() {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [q, setQ] = useState("");
  const [hits, setHits] = useState<Hit[]>([]);
  const [picked, setPicked] = useState<Hit | null>(null);
  const [desc, setDesc] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [saving, start] = useTransition();

  useEffect(() => {
    if (picked || q.trim().length < 2) { setHits([]); return; }
    let live = true;
    const t = setTimeout(async () => { const r = await searchCustomersAction(q); if (live) setHits(r); }, 250);
    return () => { live = false; clearTimeout(t); };
  }, [q, picked]);

  const reset = () => { setOpen(false); setQ(""); setPicked(null); setDesc(""); setError(null); };
  const save = () => start(async () => {
    if (!picked) return;
    const res = await addRepairAction(picked.id, desc);
    if (res.error) setError(res.error); else { reset(); router.refresh(); }
  });

  if (!open) return <button type="button" onClick={() => setOpen(true)} className="rounded-md bg-violet-700 px-3 py-1.5 text-sm font-medium text-white">+ Add repair</button>;
  return (
    <div className="w-full rounded-xl border border-violet-200 bg-white p-4 shadow-sm space-y-3 sm:w-[28rem]">
      <div className="flex items-center justify-between"><h2 className="font-semibold text-slate-900">Add a repair</h2>
        <button type="button" onClick={reset} className="text-sm text-slate-500 hover:text-slate-800">Cancel</button></div>
      {picked ? (
        <div className="flex items-center justify-between rounded-md bg-slate-50 px-3 py-2 text-sm">
          <span><b className="font-medium">{picked.name}</b>{picked.where && <span className="text-slate-500"> · {picked.where}</span>}</span>
          <button type="button" onClick={() => { setPicked(null); setQ(""); }} className="text-xs text-violet-700">Change</button>
        </div>
      ) : (
        <div className="relative">
          <input autoFocus value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search client by name, phone, email or address"
            className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm" />
          {hits.length > 0 && (
            <ul className="absolute z-10 mt-1 max-h-64 w-full overflow-y-auto rounded-md border border-slate-200 bg-white text-sm shadow-lg">
              {hits.map((h) => <li key={h.id}><button type="button" onClick={() => setPicked(h)} className="w-full px-3 py-2 text-left hover:bg-violet-50">
                <b className="font-medium">{h.name}</b>{h.where && <span className="block text-xs text-slate-500">{h.where}</span>}</button></li>)}
            </ul>
          )}
          {q.trim().length >= 2 && !hits.length && <p className="mt-1 text-xs text-slate-500">No matching clients yet…</p>}
        </div>
      )}
      <textarea value={desc} onChange={(e) => setDesc(e.target.value)} rows={3} placeholder="What needs repairing? e.g. Turf seam lifting near the patio"
        className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm" />
      {error && <p className="text-sm text-red-700">{error}</p>}
      <button type="button" disabled={!picked || !desc.trim() || saving} onClick={save}
        className="rounded-md bg-violet-700 px-4 py-2 text-sm font-medium text-white disabled:opacity-50">{saving ? "Adding…" : "Add to Repairs"}</button>
    </div>
  );
}
