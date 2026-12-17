"use client";

import { useState } from "react";
import { usd } from "@/lib/format";

/**
 * Amount box + Pay button for reps and the office when taking a card payment online (David 2026-12-16): starts at the
 * standard amount, can be changed to anything from $1 up to the balance left. Below the standard deposit, says what that
 * means for the deal (the rest stays owed until paid or a manager approves going ahead without it).
 */
export function PayAmountField({ standard, max, label, deposit, buttonClass, buttonText = "Pay {label} online: {amount}" }: {
  standard: number; max: number; label: string; deposit?: boolean; buttonClass?: string; buttonText?: string;
}) {
  const [v, setV] = useState(standard.toFixed(2));
  const n = Number(v.replace(/[$,\s]/g, ""));
  const ok = Number.isFinite(n) && n >= 1 && n <= max + 0.005;
  const shown = ok ? n : standard;
  const less = ok && deposit && n < standard - 0.005;
  const more = ok && n > standard + 0.005;
  const text = buttonText.replace("{label}", label.toLowerCase()).replace("{amount}", usd(shown, 2));
  return (
    <div className="space-y-2">
      <label className="block text-sm font-medium text-slate-700">Amount to charge
        <div className="mt-1 flex items-center rounded-xl border border-slate-300 bg-white px-3 focus-within:border-violet-500">
          <span className="text-lg text-slate-500">$</span>
          <input name="amount" value={v} onChange={(e) => setV(e.target.value)} inputMode="decimal" autoComplete="off" aria-invalid={!ok}
            className="w-full bg-transparent px-1 py-3 text-lg font-semibold tabular-nums text-slate-900 outline-none" />
          {Math.abs(n - standard) >= 0.005 && (
            <button type="button" onClick={() => setV(standard.toFixed(2))} className="shrink-0 rounded-lg px-2 py-1 text-xs font-medium text-violet-700">Reset</button>)}
        </div>
      </label>
      <p className={`text-xs ${ok ? "text-slate-500" : "text-red-700"}`}>
        {!ok ? `Type an amount from $1.00 up to ${usd(max, 2)} (the balance left).`
          : less ? `Less than the ${usd(standard, 2)} ${label.toLowerCase()}. The other ${usd(standard - n, 2)} stays owed: the deal moves on once it's paid, or a manager approves going ahead without it.`
          : more ? `More than the ${usd(standard, 2)} ${label.toLowerCase()}. The extra counts toward the balance.`
          : `${label} due: ${usd(standard, 2)}. Change it if the customer is paying a different amount (up to ${usd(max, 2)}).`}
      </p>
      <button disabled={!ok} className={buttonClass ?? "w-full rounded-xl bg-violet-700 px-6 py-4 text-lg font-semibold text-white shadow-sm active:bg-violet-800 disabled:opacity-50"}>{text}</button>
    </div>
  );
}
