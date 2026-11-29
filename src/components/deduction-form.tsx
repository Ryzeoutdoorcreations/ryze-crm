"use client";
import { useState } from "react";
import { addAdjustmentAction } from "@/app/(app)/jobs/actions";
import type { DeductLine } from "@/lib/adjustments";

const input = "rounded-md border border-slate-300 px-3 py-2 text-base sm:text-sm block w-full";

/**
 * "+ Add a deduction" on the job page. Big tap targets for the PM's iPad: pick the line that was short,
 * type how much, and the amount fills in (short qty × the line's price), then pick rep or sub.
 */
export function DeductionForm({ jobId, lines, rep, crews }: {
  jobId: string; lines: DeductLine[]; rep: { id: string; name: string } | null; crews: { id: string; name: string }[];
}) {
  const [line, setLine] = useState<DeductLine | null>(null);
  // "Other": something missed that isn't on the quote (David 2026-11-28): a description and a total.
  const [other, setOther] = useState(false);
  const [qty, setQty] = useState("");
  const [amount, setAmount] = useState("");
  const [chargeTo, setChargeTo] = useState<"rep" | "sub">(rep ? "rep" : "sub");
  const [crewId, setCrewId] = useState(crews.length === 1 ? crews[0].id : "");
  // David 2026-11-29: a deduction is charged at the install rate or the product (customer) price.
  const [basis, setBasis] = useState<"price" | "install">("price");
  const rateOf = (l: DeductLine | null, b = basis, c = crewId) => {
    if (!l) return null;
    if (b === "price") return l.unitPrice;
    const own = c ? l.installRates[c] : undefined;
    return own ?? Object.values(l.installRates)[0] ?? null;
  };
  const fill = (l: DeductLine | null, q: string, b = basis, c = crewId) => {
    const n = Number(q), r = rateOf(l, b, c);
    if (l && n > 0 && r !== null) setAmount((Math.round(n * r * 100) / 100).toFixed(2));
  };
  const rate = rateOf(line);
  return (
    <details className="rounded-lg border border-rose-200 bg-rose-50/40 px-4 py-3 text-sm">
      <summary className="cursor-pointer py-1 font-medium text-rose-800">+ Add a deduction</summary>
      <form action={addAdjustmentAction} className="mt-3 space-y-3">
        <input type="hidden" name="jobId" value={jobId} />
        {!other && <input type="hidden" name="item" value={line?.name ?? ""} />}
        <input type="hidden" name="unit" value={line?.unit ?? ""} />
        <fieldset>
          <legend className="mb-1 text-xs text-slate-600">Who pays for it?</legend>
          <div className="grid grid-cols-2 gap-2">
            {(["rep", "sub"] as const).map((k) => (
              <label key={k} className={`flex cursor-pointer flex-col rounded-lg border px-3 py-2.5 ${chargeTo === k ? "border-rose-500 bg-white ring-1 ring-rose-500" : "border-slate-300 bg-white"} ${k === "rep" && !rep ? "opacity-50" : ""}`}>
                <input type="radio" name="chargeTo" value={k} checked={chargeTo === k} disabled={k === "rep" && !rep} onChange={() => { setChargeTo(k); const b = k === "sub" && rateOf(line, "install") !== null ? "install" : "price"; setBasis(b); fill(line, qty, b); }} className="sr-only" />
                <span className="font-medium text-slate-900">{k === "rep" ? "Sales rep" : "Subcontractor"}</span>
                <span className="text-xs text-slate-500">{k === "rep" ? (rep ? `Off ${rep.name}'s commission` : "No rep on this deal") : "Off the crew's pay"}</span>
              </label>
            ))}
          </div>
        </fieldset>
        {chargeTo === "rep" && rep && <input type="hidden" name="repId" value={rep.id} />}
        {chargeTo === "sub" && (
          <label className="block text-xs text-slate-600">Crew
            <select name="crewMemberId" required value={crewId} onChange={(e) => { setCrewId(e.target.value); fill(line, qty, basis, e.target.value); }} className={input}>
              <option value="" disabled>Pick the crew</option>
              {crews.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
            </select>
            {!crews.length && <span className="mt-1 block text-slate-500">No field crews yet. Add them in Settings → Crews.</span>}
          </label>
        )}
        <div className="grid grid-cols-2 gap-2">
          {([false, true] as const).map((o) => (
            <button key={String(o)} type="button" onClick={() => { setOther(o); setLine(null); setQty(""); setAmount(""); }}
              className={`rounded-lg border px-3 py-2 text-left ${other === o ? "border-rose-500 bg-white ring-1 ring-rose-500" : "border-slate-300 bg-white"}`}>
              <span className="block font-medium text-slate-900">{o ? "Other" : "On the quote"}</span>
              <span className="block text-xs text-slate-500">{o ? "Something missed that isn't on the quote" : "A line from the contract"}</span>
            </button>))}
        </div>
        {other ? (
          <div className="grid gap-2 sm:grid-cols-[1fr_9rem]">
            <label className="block text-xs text-slate-600">Description
              <input name="item" required placeholder="e.g. Extra gravel, haul-away not quoted" className={input} /></label>
            <label className="block text-xs text-slate-600">Total $
              <input name="amount" inputMode="decimal" required value={amount} onChange={(e) => setAmount(e.target.value)} placeholder="0.00" className={input} /></label>
          </div>
        ) : (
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
        )}
        {line && !other && (
          <fieldset className="flex flex-wrap items-center gap-2 text-sm">
            <legend className="sr-only">Charge at</legend>
            <span className="text-xs text-slate-600">Charge at</span>
            {(["price", "install"] as const).map((b) => {
              const r = rateOf(line, b);
              return (
                <label key={b} className={`cursor-pointer rounded-full border px-3 py-1.5 ${basis === b ? "border-rose-500 bg-white ring-1 ring-rose-500" : "border-slate-300 bg-white"} ${r === null ? "opacity-50" : ""}`}>
                  <input type="radio" className="sr-only" checked={basis === b} disabled={r === null} onChange={() => { setBasis(b); fill(line, qty, b); }} />
                  {b === "price" ? "Product price" : "Install rate"} {r === null ? "(no rate)" : `$${r.toFixed(2)}/${line.unit || "unit"}`}
                </label>);
            })}
          </fieldset>
        )}
        {line && Number(qty) > 0 && rate !== null && <p className="text-xs text-slate-500">Filled in as {qty} {line.unit} × ${rate.toFixed(2)}. Change the amount if the deduction is different.</p>}
        <label className="block text-xs text-slate-600">What happened?
          <textarea name="reason" required={!other} rows={2} placeholder="e.g. Rep measured turf 40 sq ft short, had to add on install day" className={input} />
        </label>
        <button className="w-full rounded-md bg-rose-700 px-4 py-2.5 font-medium text-white sm:w-auto">Save deduction</button>
      </form>
    </details>
  );
}
