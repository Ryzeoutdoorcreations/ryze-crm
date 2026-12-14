"use client";
import { useState, useTransition } from "react";
import { setShadowsAction } from "@/app/(app)/leads/actions";

type Rep = { id: string; name: string };

/**
 * Reps shadowing (riding along on) an appointment: a chip per shadow with ✕ to remove, and "+ Shadow" to add one.
 * Saves straight away and goes back if that rep is off then. Credit stays with the main rep.
 */
export function ShadowPicker({ appointmentId, primaryId, shadows, reps }: { appointmentId: string; primaryId: string | null; shadows: Rep[]; reps: Rep[] }) {
  const [list, setList] = useState(shadows);
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const save = (next: Rep[]) => {
    const prev = list;
    setList(next); setError(null);
    start(async () => {
      const res = await setShadowsAction(appointmentId, next.map((r) => r.id));
      if (res.error) { setList(prev); setError(res.error); }
    });
  };
  const open = reps.filter((r) => r.id !== primaryId && !list.some((s) => s.id === r.id));
  return (
    <div className="flex flex-wrap items-center gap-1.5">
      {list.map((s) => (
        <span key={s.id} className="inline-flex items-center gap-1 rounded-full bg-indigo-50 border border-indigo-200 pl-2.5 text-sm text-indigo-900">
          <span className="text-indigo-500 text-xs">Shadow</span> {s.name}
          <button type="button" disabled={pending} onClick={() => save(list.filter((x) => x.id !== s.id))} aria-label={`Remove ${s.name}`}
            className="h-8 w-8 rounded-full text-indigo-500 hover:bg-indigo-100 hover:text-indigo-800">✕</button>
        </span>
      ))}
      {open.length > 0 && (
        <select value="" disabled={pending} aria-label="Add a rep shadowing"
          onChange={(e) => { const r = reps.find((x) => x.id === e.target.value); if (r) save([...list, r]); }}
          className="rounded-full border border-dashed border-slate-300 bg-white px-3 py-1 text-sm text-slate-600">
          <option value="">+ Shadow</option>
          {open.map((r) => <option key={r.id} value={r.id}>{r.name}</option>)}
        </select>
      )}
      {pending && <span className="text-xs text-slate-500">Saving…</span>}
      {error && <span className="text-xs text-red-700">{error}</span>}
    </div>
  );
}
