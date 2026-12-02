"use client";
import { useState } from "react";

const UNITS = ["bag", "lin ft", "roll", "ton", "pallet", "box", "ea", "cu yd", "sq ft"];
const field = "rounded-md border border-slate-300 bg-white px-2 py-2 text-base sm:text-sm";

/**
 * The "Ordering" box at the top of a price book item: whether it goes on purchase orders, which vendor, and the
 * order formula (quote qty ÷ 25 = bags), with a live example so it's easy to check.
 */
export function PoFormula({ onPo, vendorId, vendors, unit, poUnit, poPer, poOp, poRounding, quoteUnit }: {
  onPo: boolean; vendorId: string | null; vendors: { id: string; name: string }[];
  unit?: string; poUnit: string | null; poPer: number | null; poOp: string; poRounding: string; quoteUnit: string;
}) {
  const [on, setOn] = useState(onPo);
  const [useFormula, setUseFormula] = useState(!!poUnit && !!poPer);
  const [op, setOp] = useState(poOp === "multiply" ? "multiply" : "divide");
  const [per, setPer] = useState(poPer ? String(poPer) : "");
  const [u, setU] = useState(poUnit ?? "bag");
  const [round, setRound] = useState(poRounding || "up");
  const n = Number(per);
  const sample = 500;
  const exact = n > 0 ? (op === "multiply" ? sample * n : sample / n) : 0;
  const result = round === "down" ? Math.max(1, Math.floor(exact + 1e-9)) : round === "nearest" ? Math.max(1, Math.round(exact)) : Math.ceil(exact - 1e-9);
  const fmt = (x: number) => x.toLocaleString("en-US", { maximumFractionDigits: 2 });
  return (
    <fieldset className={`min-w-0 sm:col-span-6 space-y-3 rounded-xl border-2 p-3 ${on ? "border-emerald-300 bg-emerald-50/50" : "border-slate-200 bg-white"}`}>
      <input type="hidden" name="hasPo" value="1" />
      <legend className="px-1 text-sm font-semibold text-slate-900">Ordering</legend>
      <div className="flex flex-wrap items-center gap-3">
        <label className="flex items-center gap-2 text-sm font-medium text-slate-900">
          <input type="checkbox" name="onPo" checked={on} onChange={(e) => setOn(e.target.checked)} className="h-6 w-6" /> Order this on purchase orders</label>
        {on && (
          <label className="flex min-w-0 grow items-center gap-2 text-sm text-slate-700">Vendor
            <select name="vendorId" defaultValue={vendorId ?? ""} className={`${field} min-w-0 grow`}>
              <option value="">Automatic (by supply words)</option>{vendors.map((v) => <option key={v.id} value={v.id}>{v.name}</option>)}</select></label>
        )}
        {!on && <><input type="hidden" name="vendorId" value={vendorId ?? ""} /><span className="text-xs text-slate-500">Off for installation, labor and demo. Only products the vendor ships should be on.</span></>}
      </div>
      {on && (
        <div className="space-y-2">
          <label className="flex items-center gap-2 text-sm text-slate-800">
            <input type="checkbox" checked={useFormula} onChange={(e) => setUseFormula(e.target.checked)} className="h-5 w-5" /> The vendor sells it in a different unit (order formula)</label>
          {useFormula ? (
            <>
              <div className="flex flex-wrap items-center gap-2 text-sm text-slate-700">
                <span className="rounded-md bg-white px-2 py-2 font-medium ring-1 ring-slate-200">Quote qty ({quoteUnit})</span>
                <select name="poOp" value={op} onChange={(e) => setOp(e.target.value)} className={field} aria-label="Divide or multiply">
                  <option value="divide">÷ divided by</option><option value="multiply">× times</option></select>
                <input name="poPer" inputMode="decimal" value={per} onChange={(e) => setPer(e.target.value)} placeholder="25" className={`${field} w-24`} aria-label="Number" />
                <span>=</span>
                <select name="poUnit" value={u} onChange={(e) => setU(e.target.value)} className={field} aria-label="Order unit">
                  {[...new Set([u, ...UNITS])].map((x) => <option key={x}>{x}</option>)}</select>
                <select name="poRounding" value={round} onChange={(e) => setRound(e.target.value)} className={field} aria-label="Rounding">
                  <option value="up">round up</option><option value="down">round down</option><option value="nearest">round to nearest</option></select>
              </div>
              <p className="text-sm text-emerald-900">{n > 0
                ? <>Example: a quote with <b>{fmt(sample)} {quoteUnit}</b> → {fmt(sample)} {op === "multiply" ? "×" : "÷"} {fmt(n)} = {fmt(exact)} → orders <b>{fmt(result)} {u}</b></>
                : "Enter the number to see an example."}</p>
            </>
          ) : <><input type="hidden" name="poUnit" value="" /><p className="text-xs text-slate-500">Ordered in the same quantity as the quote{unit ? ` (${quoteUnit})` : ""}.</p></>}
        </div>
      )}
      {!on && <><input type="hidden" name="poUnit" value={useFormula ? u : ""} /><input type="hidden" name="poPer" value={per} /><input type="hidden" name="poOp" value={op} /><input type="hidden" name="poRounding" value={round} /></>}
    </fieldset>
  );
}
