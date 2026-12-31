"use client";
import { useState } from "react";
import { finalizeRepAction, finalizeSubAction } from "@/app/(app)/payouts/actions";

const input = "rounded-md border border-slate-300 px-3 py-2 text-base sm:text-sm block w-full";
const usd = (n: number) => `$${n.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const r2 = (v: number) => Math.round(v * 100) / 100;
const n = (v: string) => { const x = Number(v.replace(/[$,%\s]/g, "")); return isFinite(x) ? x : 0; };

/** Rep commission: confirm GoodLeap's fee, choose whether the over-15% part comes off, then finalize. */
export function RepFinalizeForm({ payDate, jobId, commission, dedTotal, discountPct, maxPct, subtotal, financed, feePct, plans = [], defaultPlan = null }: {
  payDate: string; jobId: string; commission: number; dedTotal: number; discountPct: number; maxPct: number; subtotal: number; financed: boolean; feePct: number | null;
  plans?: { name: string; fee: number }[]; defaultPlan?: string | null;
}) {
  const [fee, setFee] = useState(feePct === null ? "" : String(feePct));
  const [plan, setPlan] = useState(defaultPlan && plans.some((p) => p.name === defaultPlan) ? defaultPlan : "");
  const [take, setTake] = useState(true);
  const [other, setOther] = useState("");
  const overPct = r2(Math.max(0, discountPct + (financed ? n(fee) : 0) - maxPct));
  const overAmount = r2((overPct / 100) * subtotal);
  const pay = r2(Math.max(0, commission - dedTotal - (take && overPct > 0 ? overAmount : 0) - n(other)));
  return (
    <form action={finalizeRepAction} className="space-y-3">
      <input type="hidden" name="jobId" value={jobId} />
      <div className="grid gap-2 sm:grid-cols-2">
        {financed && plans.length > 0 && <label className="block text-xs text-slate-600 sm:col-span-2">Customer&apos;s GoodLeap plan
          <select name="plan" value={plan} onChange={(e) => { setPlan(e.target.value); const p = plans.find((x) => x.name === e.target.value); if (p) setFee(String(p.fee)); }} className={input}>
            <option value="">Pick the plan (fills in the dealer fee)</option>
            {plans.map((p) => <option key={p.name} value={p.name}>{p.name} · fee {p.fee}%</option>)}
          </select></label>}
        {financed && <label className="block text-xs text-slate-600">GoodLeap dealer fee %{feePct === null && !plan && <span className="text-amber-700"> (pick the plan above or type it)</span>}
          <input name="feePct" inputMode="decimal" required value={fee} onChange={(e) => { setFee(e.target.value); setPlan(""); }} placeholder="e.g. 9.99" className={input} /></label>}
        <label className="block text-xs text-slate-600">Other deduction $ (optional)
          <input name="other" inputMode="decimal" value={other} onChange={(e) => setOther(e.target.value)} placeholder="0.00" className={input} /></label>
      </div>
      <p className={`rounded-md px-3 py-2 text-sm ${overPct > 0 ? "bg-red-50 text-red-800" : "bg-green-50 text-green-900"}`}>
        Discount {discountPct}%{financed ? ` + GoodLeap fee ${n(fee)}%` : ""} = {r2(discountPct + (financed ? n(fee) : 0))}%
        {overPct > 0 ? ` — over the ${maxPct}% limit by ${overPct}% (${usd(overAmount)}).` : ` — within the ${maxPct}% limit.`}
      </p>
      {overPct > 0 && (
        <label className="flex items-center gap-2 text-sm text-slate-700">
          <input type="checkbox" name="takeOverage" value="1" checked={take} onChange={(e) => setTake(e.target.checked)} className="h-5 w-5 accent-rose-700" />
          Take the {usd(overAmount)} over the limit off the commission</label>
      )}
      <div className="grid gap-2 sm:grid-cols-2">
        <label className="block text-xs text-slate-600">Note (optional)<input name="note" className={input} /></label>
        <label className="block text-xs text-slate-600">Payday (first one whose cutoff it made; change if needed)<input type="date" name="payDate" required defaultValue={payDate} className={input} /></label>
      </div>
      <div className="flex flex-wrap items-center gap-3">
        <button className="rounded-md bg-violet-700 px-4 py-2.5 font-medium text-white">Finalize {usd(pay)}</button>
        <span className="text-xs text-slate-500">{usd(commission)} commission − {usd(dedTotal)} deductions{take && overPct > 0 ? ` − ${usd(overAmount)} over limit` : ""}{n(other) ? ` − ${usd(n(other))} other` : ""}</span>
      </div>
    </form>
  );
}

/** Sub pay: type the sub's invoice total, compare to the rate sheet, take off deductions, finalize. */
export function SubFinalizeForm({ jobId, crewId, expected, dedTotal, invoiceTotal = null }: { jobId: string; crewId: string; expected: number; dedTotal: number; invoiceTotal?: number | null }) {
  // Sent from the app: the invoice is already filled in, and the pay starts at its total (extras included) minus deductions.
  const [inv, setInv] = useState(invoiceTotal !== null ? invoiceTotal.toFixed(2) : "");
  const [amt, setAmt] = useState(r2(Math.max(0, (invoiceTotal ?? expected) - dedTotal)).toFixed(2));
  const [touched, setTouched] = useState(false);
  const diff = inv ? r2(n(inv) - expected) : 0;
  return (
    <form action={finalizeSubAction} className="space-y-3">
      <input type="hidden" name="jobId" value={jobId} />
      <input type="hidden" name="crewMemberId" value={crewId} />
      <div className="grid gap-2 sm:grid-cols-2">
        <label className="block text-xs text-slate-600">Sub&apos;s invoice total $
          <input name="invoiced" inputMode="decimal" value={inv} placeholder="From their invoice" className={input}
            onChange={(e) => { setInv(e.target.value); if (!touched && e.target.value) setAmt(r2(Math.max(0, Math.min(n(e.target.value), expected || n(e.target.value)) - dedTotal)).toFixed(2)); }} /></label>
        <label className="block text-xs text-slate-600">Pay them $
          <input name="amount" inputMode="decimal" required value={amt} onChange={(e) => { setAmt(e.target.value); setTouched(true); }} className={input} /></label>
      </div>
      {inv && (
        <p className={`rounded-md px-3 py-2 text-sm ${Math.abs(diff) < 0.01 ? "bg-green-50 text-green-900" : diff > 0 ? "bg-red-50 text-red-800" : "bg-amber-50 text-amber-900"}`}>
          {Math.abs(diff) < 0.01 ? "Invoice matches the rate sheet." : diff > 0 ? `Invoice is ${usd(diff)} MORE than the rate sheet says. ${invoiceTotal !== null ? "That's their extras: check the photos above." : "Check their quantities, or log a rep error on the job."}` : `Invoice is ${usd(-diff)} less than the rate sheet.`}
        </p>
      )}
      <label className="block text-xs text-slate-600">Note (optional)<input name="note" placeholder="e.g. Invoice #1042, paid by check" className={input} /></label>
      <div className="flex flex-wrap items-center gap-3">
        <button className="rounded-md bg-violet-700 px-4 py-2.5 font-medium text-white">{invoiceTotal !== null ? "Approve & finalize" : "Finalize"} {usd(n(amt))}</button>
        <span className="text-xs text-slate-500">{invoiceTotal !== null ? `Their invoice minus ${usd(dedTotal)} deductions. Change it if you don't approve an extra.` : `Starts at the lower of the invoice and the rate sheet, minus ${usd(dedTotal)} deductions. Change it if needed.`}</span>
      </div>
    </form>
  );
}
