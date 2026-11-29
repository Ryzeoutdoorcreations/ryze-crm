"use client";
import { useState } from "react";
import { addAdjustmentAction } from "@/app/(app)/jobs/actions";
import type { AdjustLine } from "@/lib/adjustments";

const input = "rounded-md border border-slate-300 px-3 py-2 text-base sm:text-sm block w-full";

/**
 * "+ Add a deduction" on the job page. Big tap targets for the PM's iPad: pick the line that was short,
 * type how much, and the amount fills in (short qty × the line's price), then pick rep or sub.
 */
export function DeductionForm({ jobId, lines, rep, crews }: {
  jobId: string; lines: AdjustLine[]; rep: { id: string; name: string } | null; crews: { id: string; name: string }[];
}) {
  const [line, setLine] = useState<AdjustLine | null>(null);
  const [qty, setQty] = useState("");
  const [amount, setAmount] = useState("");
  const [chargeTo, setChargeTo] = useState<"rep" | "sub">(rep ? "rep" : "sub");
  const fill = (l: AdjustLine | null, q: string) => {
    const n = Number(q);
    if (l && n > 0) setAmount((Math.round(n * l.unitPrice * 100) / 100).toFixed(2));
  };
  return (
    <details className="rounded-lg border border-rose-200 bg-rose-50/40 px-4 py-3 text-sm">
      <summary className="cursor-pointer py-1 font-medium text-rose-800">+ Add a deduction</summary>
      <form action={addAdjustmentAction} className="mt-3 space-y-3">
        <input type="hidden" name="jobId" value={jobId} />
        <input type="hidden" name="item" value={line?.name ?? ""} />
        <input type="hidden" name="unit" value={line?.unit ?? ""} />
        <fieldset>
          <legend className="mb-1 text-xs text-slate-600">Who pays for it?</legend>
          <div className="grid grid-cols-2 gap-2">
            {(["rep", "sub"] as const).map((k) => (
              <label key={k} className={`flex cursor-pointer flex-col rounded-lg border px-3 py-2.5 ${chargeTo === k ? "border-rose-500 bg-white ring-1 ring-rose-500" : "border-slate-300 bg-white"} ${k === "rep" && !rep ? "opacity-50" : ""}`}>
                <input type="radio" name="chargeTo" value={k} checked={chargeTo === k} disabled={k === "rep" && !rep} onChange={() => setChargeTo(k)} className="sr-only" />
                <span className="font-medium text-slate-900">{k === "rep" ? "Sales rep" : "Subcontractor"}</span>
                <span className="text-xs text-slate-500">{k === "rep" ? (rep ? `Off ${rep.name}'s commission` : "No rep on this deal") : "Off the crew's pay"}</span>
              </label>
            ))}
          </div>
        </fieldset>
        {chargeTo === "rep" && rep && <input type="hidden" name="repId" value={rep.id} />}
        {chargeTo === "sub" && (
          <label className="block text-xs text-slate-600">Crew
            <select name="crewMemberId" required defaultValue={crews.length === 1 ? crews[0].id : ""} className={input}>
              <option value="" disabled>Pick the crew</option>
              {crews.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
            </select>
            {!crews.length && <span className="mt-1 block text-slate-500">No field crews yet. Add them in Settings → Crews.</span>}
          </label>
        )}
        <div className="grid gap-2 sm:grid-cols-[1fr_8rem_8rem]">
          <label className="block text-xs text-slate-600">Line item (optional)
            <select className={input} value={line?.name ?? ""} onChange={(e) => { const l = lines.find((x) => x.name === e.target.value) ?? null; setLine(l); fill(l, qty); }}>
              <option value="">Not about one line</option>
              {lines.map((l) => <option key={l.name} value={l.name}>{l.name} ({l.quantity} {l.unit})</option>)}
            </select>
          </label>
          <label className="block text-xs text-slate-600">Short by{line?.unit ? ` (${line.unit})` : ""}
            <input name="quantity" inputMode="decimal" value={qty} onChange={(e) => { setQty(e.target.value); fill(line, e.target.value); }} placeholder="e.g. 40" className={input} />
          </label>
          <label className="block text-xs text-slate-600">Amount $
            <input name="amount" inputMode="decimal" required value={amount} onChange={(e) => setAmount(e.target.value)} placeholder="0.00" className={input} />
          </label>
        </div>
        {line && Number(qty) > 0 && <p className="text-xs text-slate-500">Filled in as {qty} {line.unit} × ${line.unitPrice.toFixed(2)} (the customer price per {line.unit || "unit"}). Change it if the deduction is different.</p>}
        <label className="block text-xs text-slate-600">What happened?
          <textarea name="reason" required rows={2} placeholder="e.g. Rep measured turf 40 sq ft short, had to add on install day" className={input} />
        </label>
        <button className="w-full rounded-md bg-rose-700 px-4 py-2.5 font-medium text-white sm:w-auto">Save deduction</button>
      </form>
    </details>
  );
}
