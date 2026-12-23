"use client";
import { useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { assignCustomerRepAction } from "@/app/(app)/customers/[id]/rep-actions";

type Rep = { id: string; name: string; me?: boolean };

/**
 * "Assign rep" / "Change rep" for the whole client (not one appointment), on the customer page. Same .confirm-pop
 * sheet as the appointment card's RepChanger, big rows for phones and iPads.
 */
export function CustomerRepPicker({ customerId, current, reps, compact }: { customerId: string; current: Rep | null; reps: Rep[]; compact?: boolean }) {
  const box = useRef<HTMLDetailsElement>(null);
  const router = useRouter();
  const [pick, setPick] = useState(current?.id ?? "");
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const close = () => { if (box.current) box.current.open = false; };
  const save = () => {
    setError(null);
    start(async () => {
      const res = await assignCustomerRepAction(customerId, pick || null);
      if (res.error) { setError(res.error); return; }
      close();
      router.refresh();
    });
  };
  const chosen = reps.find((r) => r.id === pick);
  const row = "flex min-h-12 w-full cursor-pointer items-center gap-3 rounded-lg border px-3 py-2 text-left text-base";
  return (
    <details ref={box} className="confirm-pop inline-block align-middle" onToggle={(e) => { if (e.currentTarget.open) { setPick(current?.id ?? ""); setError(null); } }}>
      <summary className={`inline-flex cursor-pointer items-center gap-1 rounded-md border border-violet-300 font-medium text-violet-700 hover:bg-violet-50 active:bg-violet-50 ${compact ? "min-h-8 px-2 py-0.5 text-xs" : "min-h-9 px-2.5 py-1 text-sm"}`}>
        <svg viewBox="0 0 24 24" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" aria-hidden>
          <path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2M9 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8ZM19 8v6M22 11h-6" /></svg>
        {current ? "Change rep" : "Assign rep"}
      </summary>
      <div className="confirm-pop-panel space-y-3 rounded-2xl bg-white p-5 shadow-xl" role="dialog" aria-label="Sales rep for this client">
        <div>
          <h3 className="text-lg font-semibold text-slate-900">{current ? "Change the sales rep" : "Assign a sales rep"}</h3>
          <p className="text-sm text-slate-500">For this client, no appointment needed{current ? ` · now ${current.name}` : ""}</p>
        </div>
        <div className="max-h-[50vh] space-y-1.5 overflow-y-auto" role="radiogroup">
          {reps.map((r) => (
            <label key={r.id} className={`${row} ${pick === r.id ? "border-violet-500 bg-violet-50" : "border-slate-200"}`}>
              <input type="radio" name={`crep-${customerId}`} value={r.id} checked={pick === r.id} onChange={() => setPick(r.id)} className="h-5 w-5 accent-violet-700" />
              <span className="grow">{r.name}{r.id === current?.id && <span className="ml-1 text-xs text-slate-500">(current)</span>}</span>
            </label>
          ))}
          {current && (
            <label className={`${row} ${pick === "" ? "border-violet-500 bg-violet-50" : "border-slate-200"} text-slate-600`}>
              <input type="radio" name={`crep-${customerId}`} value="" checked={pick === ""} onChange={() => setPick("")} className="h-5 w-5 accent-violet-700" />
              No rep
            </label>
          )}
        </div>
        {pick && pick !== current?.id && <p className="text-xs text-slate-500">{chosen?.me ? "You're set as this client's sales rep." : `${chosen?.name ?? "The rep"} sees this client, their deals and quotes in their own lists and gets a phone alert.`} Booked appointments keep their rep.</p>}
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
