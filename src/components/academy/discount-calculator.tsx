"use client";
import { useState } from "react";
import { DISCOUNT } from "@/lib/academy";

const money = (n: number) => n.toLocaleString("en-US", { style: "currency", currency: "USD", minimumFractionDigits: 2, maximumFractionDigits: 2 });

/**
 * Training calculator for the discount policy (David 2026-12-06): enter the original investment and a discount to see
 * the discount amount, the final investment and who has to approve it. It never saves anything, never touches a quote
 * and never approves a discount.
 */
export function DiscountCalculator() {
  const [price, setPrice] = useState("30000");
  const [pct, setPct] = useState(7);
  const base = Math.max(0, Number(price.replace(/[^0-9.]/g, "")) || 0);
  const amount = Math.round(base * pct) / 100;
  const status = pct <= 0 ? { tone: "border-slate-200 bg-slate-50 text-slate-800", title: "No discount", text: "Nothing to approve." }
    : pct <= DISCOUNT.rep ? { tone: "border-emerald-300 bg-emerald-50 text-emerald-900", title: "Within representative authority", text: `Up to ${DISCOUNT.rep}% total, the representative can authorize the discount.` }
    : { tone: "border-amber-300 bg-amber-50 text-amber-900", title: "MOD approval required", text: `Above ${DISCOUNT.rep}%, the discount needs the Manager on Duty's approval before it is offered. It is not approved until the MOD approves it.` };
  return (
    <div className="space-y-4 rounded-2xl border border-slate-200 bg-white p-4 sm:p-5">
      <label className="block text-sm font-semibold text-slate-700">Original investment
        <div className="mt-1 flex items-center rounded-xl border border-slate-300 bg-white px-3 focus-within:ring-2 focus-within:ring-violet-500">
          <span className="text-slate-500">$</span>
          <input inputMode="decimal" value={price} onChange={(e) => setPrice(e.target.value)} className="w-full bg-transparent px-2 py-3 text-lg text-slate-900 outline-none" aria-label="Original investment in dollars" />
        </div>
      </label>
      <div>
        <div className="flex items-baseline justify-between text-sm font-semibold text-slate-700"><span>Total discount</span><span className="text-2xl text-slate-900">{pct}%</span></div>
        <input type="range" min={0} max={DISCOUNT.max} step={0.5} value={pct} onChange={(e) => setPct(Number(e.target.value))} className="mt-2 w-full accent-violet-700" aria-label="Discount percent" />
        <div className="mt-1 flex justify-between text-xs text-slate-500"><span>0%</span><span>Rep {DISCOUNT.rep}%</span><span>Max {DISCOUNT.max}%</span></div>
        <div className="mt-2 flex flex-wrap gap-1.5">
          {[5, 7, 10, 12, 15].map((v) => <button key={v} type="button" onClick={() => setPct(v)} className={`rounded-full px-3 py-1 text-sm font-semibold ${pct === v ? "bg-violet-700 text-white" : "bg-slate-100 text-slate-700"}`}>{v}%</button>)}
        </div>
      </div>
      <div className="grid grid-cols-2 gap-2">
        <div className="rounded-xl bg-slate-50 px-3 py-2.5"><p className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">Discount amount</p><p className="text-lg font-bold text-slate-900">{money(amount)}</p></div>
        <div className="rounded-xl bg-slate-50 px-3 py-2.5"><p className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">Final investment</p><p className="text-lg font-bold text-slate-900">{money(base - amount)}</p></div>
      </div>
      <div className={`rounded-xl border px-3 py-2.5 ${status.tone}`} role="status">
        <p className="font-semibold">{status.title}</p>
        <p className="text-sm">{status.text}</p>
      </div>
      <p className="text-xs text-slate-500">The slider stops at {DISCOUNT.max}%: a total discount above {DISCOUNT.max}% is not permitted. For training only. This calculator does not approve a discount or change any quote.</p>
    </div>
  );
}
