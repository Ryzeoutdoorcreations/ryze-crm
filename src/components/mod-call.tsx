"use client";
import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { saveOrQueue } from "@/lib/offline/sync";

export type ModPerson = { id: string; name: string };

const pill = (on: boolean) => `rounded-full border px-3.5 py-2 text-sm transition ${on ? "border-violet-700 bg-violet-700 text-white" : "border-slate-300 bg-white text-slate-700 hover:bg-slate-50"}`;

/** "Did you close it with a MOD call?" Yes / No, then who took the call (David 2026-12-16). */
export function ModCallFields({ people, used, byId, onUsed, onBy }: { people: ModPerson[]; used: boolean | null; byId: string;
  onUsed: (v: boolean) => void; onBy: (id: string) => void }) {
  return (
    <div className="space-y-3">
      <div><p className="text-sm font-medium text-slate-800">Did you close it with a MOD call?</p>
        <div className="mt-1.5 flex gap-2">
          <button type="button" onClick={() => onUsed(true)} className={pill(used === true)}>Yes</button>
          <button type="button" onClick={() => onUsed(false)} className={pill(used === false)}>No</button></div></div>
      {used && (
        <div><p className="text-sm font-medium text-slate-800">Who took the MOD call?</p>
          <div className="mt-1.5 flex flex-wrap gap-2">
            {people.map((x) => <button key={x.id} type="button" onClick={() => onBy(x.id)} className={pill(byId === x.id)}>{x.name}</button>)}
            {!people.length && <p className="text-sm text-slate-500">No MOD managers yet. An Owner or Admin can pick them in Settings › Users.</p>}
          </div></div>
      )}
    </div>
  );
}

/**
 * Asks (or changes) the MOD answer for one deal and saves it. Pop-up after a contract is signed, and the customer page.
 * With no signal the answer waits on the phone, so the pop-up never traps a rep who did answer.
 */
export function ModCallAsk({ opportunityId, customer, people, initial, onDone, onCancel, saveLabel = "Save" }: { opportunityId: string; customer: string; people: ModPerson[];
  initial?: { used: boolean | null; byId: string | null }; onDone?: (message: string) => void; onCancel?: () => void; saveLabel?: string }) {
  const router = useRouter();
  const [used, setUsed] = useState<boolean | null>(initial?.used ?? null);
  const [byId, setBy] = useState(initial?.byId ?? "");
  const [error, setError] = useState("");
  const [pending, start] = useTransition();
  const save = () => start(async () => {
    setError("");
    if (used === null) { setError("Pick Yes or No."); return; }
    if (used && !byId) { setError("Who took the MOD call?"); return; }
    const answer = used ? `MOD call with ${people.find((x) => x.id === byId)?.name ?? "a manager"}` : "no MOD call";
    const r = await saveOrQueue("mod_call", { opportunityId, used, byId: used ? byId : null }, `${customer}: ${answer}`, `mod:${opportunityId}`);
    if (r.status === "error") { setError(r.error); router.refresh(); return; } // the deal or the MOD list may have changed since this opened
    onDone?.(r.status === "queued" ? `Saved on this phone: ${answer}. It uploads when you have signal.` : `Saved: ${answer}.`);
    if (r.status === "sent") router.refresh(); // refreshing with no signal would leave the app for an error page
  });
  return (
    <div className="space-y-3">
      <ModCallFields people={people} used={used} byId={byId} onUsed={(v) => { setUsed(v); setError(""); }} onBy={(id) => { setBy(id); setError(""); }} />
      {error && <p className="text-sm text-red-700">{error}</p>}
      <div className="flex flex-wrap gap-2">
        <button type="button" disabled={pending} onClick={save} className="rounded-lg bg-violet-700 px-5 py-2.5 text-sm font-semibold text-white disabled:opacity-60">{pending ? "Saving…" : saveLabel}</button>
        {onCancel && <button type="button" disabled={pending} onClick={onCancel} className="rounded-lg border border-slate-300 bg-white px-4 py-2.5 text-sm text-slate-700">Cancel</button>}
      </div>
    </div>
  );
}

/** Customer page line for a signed deal: the MOD answer, with Answer / Change. */
export function ModCallEditor({ opportunityId, title, people, used, byId, byName, canEdit }: { opportunityId: string; title: string; people: ModPerson[];
  used: boolean | null; byId: string | null; byName: string | null; canEdit: boolean }) {
  const [open, setOpen] = useState(false);
  const [done, setDone] = useState("");
  const answer = used === null ? "Closed with a MOD call? Not answered yet" : used ? `Closed with a MOD call · ${byName ?? "a manager"}` : "Closed without a MOD call";
  return (
    <div className={`rounded-xl border p-4 ${used === null ? "border-amber-300 bg-amber-50" : "border-slate-200 bg-white"}`}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="min-w-0">
          <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">MOD call · {title}</p>
          <p className={`font-medium ${used === null ? "text-amber-900" : "text-slate-900"}`}>{used ? "📞 " : ""}{answer}</p>
        </div>
        {canEdit && !open && <button type="button" onClick={() => { setOpen(true); setDone(""); }}
          className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-sm font-medium text-violet-700">{used === null ? "Answer" : "Change"}</button>}
      </div>
      {done && <p className="mt-2 text-sm text-green-800">{done}</p>}
      {open && <div className="mt-3"><ModCallAsk opportunityId={opportunityId} customer={title}
        people={byId && byName && !people.some((x) => x.id === byId) ? [...people, { id: byId, name: byName }] : people} initial={{ used, byId }}
        onDone={(m) => { setOpen(false); setDone(m); }} onCancel={() => setOpen(false)} /></div>}
    </div>
  );
}
