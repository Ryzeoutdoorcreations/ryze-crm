"use client";
import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { addPermitAction, deletePermitAction, savePermitAction } from "@/app/(app)/projects/actions";

export type PermitView = { id: string; kind: string; name: string; status: string; submitted: string; approved: string; number: string | null; notes: string | null;
  waitingDays: number | null; files: { id: string; name: string }[] };
const KINDS = [["hoa", "HOA approval"], ["city", "City permit"], ["bluestake", "811 / Blue Stake"], ["other", "Other"]] as const;
const STATUS: Record<string, [string, string]> = { needed: ["Not submitted", "bg-slate-400"], submitted: ["Waiting", "bg-amber-500"], approved: ["Approved", "bg-green-600"], denied: ["Denied", "bg-red-600"] };
const input = "rounded-md border border-slate-300 bg-white px-2 py-1.5 text-base sm:text-sm block w-full";

/** Permits and approvals on a job: HOA, city permit, 811 / Blue Stake. */
export function JobPermits({ jobId, permits, canEdit, waitDays }: { jobId: string; permits: PermitView[]; canEdit: boolean; waitDays: number }) {
  const router = useRouter();
  const [busy, start] = useTransition();
  const [error, setError] = useState("");
  const [openId, setOpenId] = useState<string | null>(null);
  const run = (fn: () => Promise<{ error?: string }>, after?: () => void) => start(async () => {
    setError(""); const r = await fn(); if (r.error) setError(r.error); else after?.(); router.refresh();
  });

  return (
    <div className="space-y-2">
      {permits.length ? (
        <ul className="divide-y divide-slate-100">
          {permits.map((p) => {
            const [label, dot] = STATUS[p.status] ?? STATUS.needed;
            const late = p.status === "submitted" && (p.waitingDays ?? 0) > waitDays;
            return (
              <li key={p.id} className="py-2">
                <button type="button" onClick={() => setOpenId(openId === p.id ? null : p.id)} className="flex w-full items-center gap-3 text-left text-sm" disabled={!canEdit && !p.files.length && !p.notes}>
                  <span className={`h-2.5 w-2.5 shrink-0 rounded-full ${dot}`} />
                  <span className="min-w-0 flex-1"><span className="font-medium text-slate-900">{p.name}</span>
                    <span className={`block text-xs ${late ? "text-amber-700 font-medium" : "text-slate-500"}`}>
                      {label}{p.status === "submitted" && p.waitingDays != null ? ` · ${p.waitingDays} day${p.waitingDays === 1 ? "" : "s"} since submitted` : ""}
                      {p.status === "approved" && p.approved ? ` · ${p.approved}` : ""}{p.number ? ` · #${p.number}` : ""}{p.files.length ? ` · 📎 ${p.files.length}` : ""}</span></span>
                  <span className="text-slate-300">{openId === p.id ? "▾" : "›"}</span>
                </button>
                {openId === p.id && (
                  <form className="mt-2 space-y-2 rounded-lg bg-slate-50 p-3" action={(f) => run(() => savePermitAction(f), () => setOpenId(null))}>
                    <input type="hidden" name="id" value={p.id} />
                    <fieldset disabled={!canEdit} className="grid gap-2 sm:grid-cols-2">
                      <label className="text-xs text-slate-600">Name<input name="name" defaultValue={p.name} className={input} /></label>
                      <label className="text-xs text-slate-600">Status<select name="status" defaultValue={p.status} className={input}>
                        {Object.entries(STATUS).map(([k, [l]]) => <option key={k} value={k}>{l}</option>)}</select></label>
                      <label className="text-xs text-slate-600">Submitted<input type="date" name="submittedAt" defaultValue={p.submitted} className={input} /></label>
                      <label className="text-xs text-slate-600">Approved / answered<input type="date" name="approvedAt" defaultValue={p.approved} className={input} /></label>
                      <label className="text-xs text-slate-600">Permit or ticket #<input name="number" defaultValue={p.number ?? ""} className={input} /></label>
                      <label className="text-xs text-slate-600">Attach a document<input type="file" name="file" accept="application/pdf,image/*" className="block w-full text-sm" /></label>
                      <label className="text-xs text-slate-600 sm:col-span-2">Notes<textarea name="notes" rows={2} defaultValue={p.notes ?? ""} className={input} /></label>
                    </fieldset>
                    {p.files.length > 0 && <ul className="flex flex-wrap gap-2">{p.files.map((f) => (
                      <li key={f.id} className="flex items-center gap-1 rounded-full bg-white border border-slate-200 px-2.5 py-1 text-xs">
                        <a href={`/api/permit-files/${f.id}`} target="_blank" rel="noreferrer" className="text-violet-700">📎 {f.name}</a>
                        {canEdit && <button type="button" onClick={() => run(() => deletePermitAction(p.id, f.id))} aria-label={`Remove ${f.name}`} className="text-slate-400 hover:text-red-600">✕</button>}
                      </li>))}</ul>}
                    {canEdit && <div className="flex gap-2">
                      <button disabled={busy} className="rounded-md bg-violet-700 px-4 py-1.5 text-sm font-medium text-white disabled:opacity-50">Save</button>
                      <button type="button" disabled={busy} onClick={() => run(() => deletePermitAction(p.id))} className="ml-auto rounded-md border border-red-200 px-3 py-1.5 text-sm text-red-700">Remove</button>
                    </div>}
                  </form>
                )}
              </li>);
          })}
        </ul>
      ) : <p className="text-sm text-slate-500">No permits or approvals on this job.</p>}
      {canEdit && (
        <div className="flex flex-wrap items-center gap-1.5">
          <span className="text-sm text-slate-600">Add</span>
          {KINDS.map(([k, l]) => <button key={k} type="button" disabled={busy} onClick={() => run(() => addPermitAction(jobId, k))}
            className="rounded-full border border-violet-200 bg-violet-50 px-3 py-1 text-sm text-violet-800 disabled:opacity-50">+ {l}</button>)}
        </div>
      )}
      {error && <p className="rounded-md bg-red-50 border border-red-200 px-3 py-1.5 text-sm text-red-800">{error}</p>}
    </div>
  );
}
