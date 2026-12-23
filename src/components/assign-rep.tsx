"use client";
import { useActionState, useState } from "react";
import { assignRepAction } from "@/app/(app)/leads/actions";
import { pickableReps } from "@/lib/rep-pick";

/** Rep picker on an appointment: saves as soon as a rep is picked, and goes back if the rep is off then. A rep can be on more than one appointment at the same time. */
export function AssignRep({ appointmentId, repId, reps }: { appointmentId: string; repId: string | null; reps: { id: string; name: string; sales?: boolean; me?: boolean }[] }) {
  const [value, setValue] = useState(repId ?? "");
  const [state, action, pending] = useActionState(async (prev: { error?: string; ok?: boolean } | null, f: FormData) => {
    const res = await assignRepAction(prev, f);
    if (res.error) setValue(repId ?? "");
    return res;
  }, null);
  return (
    <form action={action} className="flex items-center gap-2">
      <input type="hidden" name="appointmentId" value={appointmentId} />
      <select name="repId" value={value} disabled={pending} onChange={(e) => { setValue(e.target.value); e.currentTarget.form?.requestSubmit(); }}
        className={`rounded-md border px-2 py-1 text-sm ${value ? "border-slate-300" : "border-amber-400 bg-amber-50 text-amber-900"}`}>
        <option value="">No rep yet</option>
        {pickableReps(reps, repId).map((r) => <option key={r.id} value={r.id}>{r.name}</option>)}
      </select>
      {pending && <span className="text-xs text-slate-500">Saving…</span>}
      {state?.error && <span className="text-xs text-red-700">{state.error}</span>}
    </form>
  );
}
