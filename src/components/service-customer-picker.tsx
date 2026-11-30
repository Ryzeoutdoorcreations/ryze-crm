"use client";
import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { searchServiceCustomersAction } from "@/app/(app)/service/actions";

type Hit = { id: string; name: string; where: string; jobs: number };

/** Step 1 of a new service call: find the customer as you type. */
export function ServiceCustomerPicker() {
  const router = useRouter();
  const [q, setQ] = useState("");
  const [hits, setHits] = useState<Hit[]>([]);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    if (q.trim().length < 2) { setHits([]); return; }
    const t = setTimeout(async () => { setBusy(true); setHits(await searchServiceCustomersAction(q)); setBusy(false); }, 250);
    return () => clearTimeout(t);
  }, [q]);
  return (
    <div className="space-y-2">
      <input autoFocus value={q} onChange={(e) => setQ(e.target.value)} placeholder="Customer name, phone or street"
        className="w-full rounded-xl border border-slate-300 bg-white px-4 py-3 text-base" />
      {busy && <p className="px-1 text-sm text-slate-500">Searching…</p>}
      {hits.length > 0 && (
        <ul className="divide-y divide-slate-100 overflow-hidden rounded-xl border border-slate-200 bg-white">
          {hits.map((h) => (
            <li key={h.id}>
              <button type="button" onClick={() => router.push(`/service/new?customer=${h.id}`)} className="flex w-full items-center gap-3 px-4 py-3 text-left active:bg-slate-100 hover:bg-slate-50">
                <span className="min-w-0 flex-1"><span className="block truncate font-semibold text-slate-900">{h.name}</span>
                  <span className="block truncate text-sm text-slate-500">{h.where || "No address"}</span></span>
                <span className="shrink-0 text-sm text-slate-500">{h.jobs} {h.jobs === 1 ? "job" : "jobs"}</span>
              </button>
            </li>))}
        </ul>
      )}
      {!busy && q.trim().length >= 2 && !hits.length && <p className="px-1 text-sm text-slate-500">No customers match.</p>}
    </div>
  );
}
