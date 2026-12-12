"use client";
import { useState } from "react";
import { createInvoiceAction } from "@/app/(app)/invoices/actions";

type Row = { key: number; name: string; qty: string; price: string; desc: string; showDesc: boolean };
const num = (v: string) => { const n = Number(v.replace(/[$,\s]/g, "")); return Number.isFinite(n) ? n : 0; };
const usd = (n: number) => n.toLocaleString("en-US", { style: "currency", currency: "USD" });
const field = "block w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-base text-slate-900 sm:text-sm";
const blank = (key: number): Row => ({ key, name: "", qty: "1", price: "", desc: "", showDesc: false });

/**
 * "New invoice" on the customer page: a one-off charge not tied to a job (David 2026-12-10).
 * Items with quantity and price, a live total, then "Create and collect payment" (opens the invoice ready for
 * card, card on file, check or cash) or "Save as draft".
 */
export function StandaloneInvoiceForm({ customerId, back, cancelHref, hasJobs, error }: { customerId: string; back: string; cancelHref: string; hasJobs?: boolean; error?: string }) {
  const [rows, setRows] = useState<Row[]>([blank(0)]);
  const [next, setNext] = useState(1);
  const set = (key: number, patch: Partial<Row>) => setRows((rs) => rs.map((r) => (r.key === key ? { ...r, ...patch } : r)));
  const total = rows.reduce((t, r) => t + Math.round(num(r.qty || "1") * num(r.price) * 100) / 100, 0);
  return (
    <form action={createInvoiceAction} className="space-y-4 rounded-xl border border-violet-200 bg-violet-50/40 p-4 text-sm">
      <input type="hidden" name="customerId" value={customerId} />
      <input type="hidden" name="back" value={back} />
      <input type="hidden" name="kind" value="standard" />
      <div>
        <p className="text-base font-semibold text-slate-900">New invoice</p>
        <p className="text-xs text-slate-500">For a one-off charge that isn&apos;t part of a job (extra work, a service fee, a product).{hasJobs ? " To bill against a job, open the job instead." : ""}</p>
      </div>
      {error && <p className="rounded-md border border-red-200 bg-red-50 px-3 py-2 text-red-800">{error}</p>}
      <label className="block text-xs font-medium text-slate-600">Title (optional)
        <input name="subject" placeholder="e.g. Extra turf, Sprinkler repair" className={`mt-1 ${field}`} /></label>

      <div className="space-y-3">
        {rows.map((r, i) => {
          const line = Math.round(num(r.qty || "1") * num(r.price) * 100) / 100;
          return (
            <div key={r.key} className="space-y-2 rounded-lg border border-slate-200 bg-white p-3">
              <div className="flex items-center gap-2">
                <p className="text-xs font-semibold uppercase tracking-wide text-slate-400">Item {i + 1}</p>
                {rows.length > 1 && <button type="button" onClick={() => setRows((rs) => rs.filter((x) => x.key !== r.key))}
                  className="ml-auto rounded-md px-2 py-1 text-xs text-red-600 hover:bg-red-50">Remove</button>}
              </div>
              <input name="itemName" value={r.name} onChange={(e) => set(r.key, { name: e.target.value })} placeholder="What it's for" aria-label="Item" className={field} />
              <div className="grid grid-cols-[5rem_1fr_auto] items-end gap-2">
                <label className="text-xs text-slate-600">Qty
                  <input name="itemQty" value={r.qty} onChange={(e) => set(r.key, { qty: e.target.value })} inputMode="decimal" className={`mt-1 ${field}`} /></label>
                <label className="text-xs text-slate-600">Price each
                  <input name="itemPrice" value={r.price} onChange={(e) => set(r.key, { price: e.target.value })} inputMode="decimal" placeholder="0.00" className={`mt-1 ${field}`} /></label>
                <p className="min-w-20 pb-2 text-right font-medium tabular-nums text-slate-900">{usd(line)}</p>
              </div>
              {r.showDesc
                ? <textarea name="itemDesc" value={r.desc} onChange={(e) => set(r.key, { desc: e.target.value })} rows={2} placeholder="Details the customer sees (optional)" className={field} />
                : <><input type="hidden" name="itemDesc" value="" />
                  <button type="button" onClick={() => set(r.key, { showDesc: true })} className="text-xs font-medium text-violet-700">+ Add details</button></>}
            </div>);
        })}
        <button type="button" onClick={() => { setRows((rs) => [...rs, blank(next)]); setNext(next + 1); }}
          className="w-full rounded-lg border border-dashed border-violet-300 bg-white px-3 py-2.5 font-medium text-violet-700 hover:bg-violet-50">+ Add another item</button>
      </div>

      <div className="flex flex-wrap items-end gap-3">
        <label className="text-xs font-medium text-slate-600">Due date (optional)
          <input type="date" name="dueAt" className={`mt-1 ${field} w-auto`} /></label>
        <p className="ml-auto text-right"><span className="block text-xs text-slate-500">Total</span>
          <span className="text-xl font-bold tabular-nums text-slate-900">{usd(total)}</span></p>
      </div>

      <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
        <button name="then" value="collect" disabled={!(total > 0)}
          className="rounded-xl bg-green-700 px-5 py-3 text-base font-semibold text-white disabled:opacity-40 sm:text-sm">Create and collect payment</button>
        <button name="then" value="draft" disabled={!(total > 0)}
          className="rounded-xl border border-slate-300 bg-white px-5 py-3 text-base font-medium text-slate-700 disabled:opacity-40 sm:text-sm">Save as draft</button>
        <a href={cancelHref} className="px-2 py-2 text-center text-slate-500 sm:ml-auto">Cancel</a>
      </div>
      <p className="text-xs text-slate-500">Create and collect payment opens the invoice ready to take a card, charge a card on file, record a check or cash, or email it. A draft waits until you send it.</p>
    </form>
  );
}
