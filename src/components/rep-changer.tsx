"use client";
import { useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { changeRepAction } from "@/app/(app)/leads/actions";

type Rep = { id: string; name: string; busy?: string | null; /** The signed-in person: no phone alert to themselves */ me?: boolean };

/**
 * "Change rep" on a customer's appointment card. Opens a .confirm-pop sheet listing the reps (off or already-booked ones say why; booked ones can still be picked),
 * and saves through the same assign step as the calendar, so the new rep gets their phone alert and the
 * customer gets the "meet your rep" intro.
 */
export function RepChanger({ appointmentId, when, current, reps }: { appointmentId: string; when: string; current: { id: string; name: string } | null; reps: Rep[] }) {
  const box = useRef<HTMLDetailsElement>(null);
  const router = useRouter();
  const [pick, setPick] = useState(current?.id ?? "");
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const close = () => { if (box.current) box.current.open = false; };
  const save = () => {
    setError(null);
    start(async () => {
      const res = await changeRepAction(appointmentId, pick || null);
      if (res.error) { setError(res.error); return; }
      close();
      router.refresh();
    });
  };
  const chosen = reps.find((r) => r.id === pick);
  const row = "flex min-h-12 w-full cursor-pointer items-center gap-3 rounded-lg border px-3 py-2 text-left text-base";
  return (
    <details ref={box} className="confirm-pop inline-block align-middle" onToggle={(e) => { if (e.currentTarget.open) { setPick(current?.id ?? ""); setError(null); } }}>
      <summary className="ml-2 inline-flex min-h-9 cursor-pointer items-center gap-1 rounded-md border border-violet-300 px-2.5 py-1 text-sm font-medium text-violet-700 hover:bg-violet-50 active:bg-violet-50">
        <svg viewBox="0 0 24 24" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" aria-hidden>
          <path d="M12 20h9M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4Z" /></svg>
        {current ? "Change rep" : "Assign rep"}
      </summary>
      <div className="confirm-pop-panel space-y-3 rounded-2xl bg-white p-5 shadow-xl" role="dialog" aria-label="Change the rep">
        <div>
          <h3 className="text-lg font-semibold text-slate-900">{current ? "Change the rep" : "Assign a rep"}</h3>
          <p className="text-sm text-slate-500">{when}{current ? ` · now ${current.name}` : ""}</p>
        </div>
        <div className="space-y-1.5" role="radiogroup">
          {reps.map((r) => (
            <label key={r.id} className={`${row} ${pick === r.id ? "border-violet-500 bg-violet-50" : "border-slate-200"}`}>
              <input type="radio" name={`rep-${appointmentId}`} value={r.id} checked={pick === r.id} onChange={() => setPick(r.id)} className="h-5 w-5 accent-violet-700" />
              <span className="grow">{r.name}{r.id === current?.id && <span className="ml-1 text-xs text-slate-500">(current)</span>}</span>
              {r.busy && r.id !== current?.id && <span className="text-xs text-amber-700">{r.busy}</span>}
            </label>
          ))}
          {current && (
            <label className={`${row} ${pick === "" ? "border-violet-500 bg-violet-50" : "border-slate-200"} text-slate-600`}>
              <input type="radio" name={`rep-${appointmentId}`} value="" checked={pick === ""} onChange={() => setPick("")} className="h-5 w-5 accent-violet-700" />
              No rep yet
            </label>
          )}
        </div>
        {pick && pick !== current?.id && <p className="text-xs text-slate-500">{chosen?.me ? "The" : `${chosen?.name ?? "The rep"} gets a phone alert, and the`} customer gets the &ldquo;meet your rep&rdquo; intro.</p>}
        {error && <p className="rounded-md border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-800">{error}</p>}
        <div className="flex gap-2">
          <button type="button" onClick={close} className="h-12 flex-1 rounded-lg border border-slate-300 text-base font-medium text-slate-700">Cancel</button>
          <button type="button" onClick={save} disabled={pending || pick === (current?.id ?? "")}
            className="h-12 flex-1 rounded-lg bg-violet-700 text-base font-semibold text-white disabled:opacity-50">{pending ? "Saving…" : "Save"}</button>
        </div>
      </div>
    </details>
  );
}
