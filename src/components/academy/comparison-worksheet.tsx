"use client";
import { useState } from "react";

const ROWS = ["Quantities", "Product", "Demolition", "Base", "Accessories", "Exclusions", "Warranties", "Unknowns"];

/**
 * Competing-proposal comparison worksheet (Advanced Sales Mastery Quick Reference): line up Ryze's proposal against a
 * competing one, item by item, before talking price. Kept on this screen only: nothing is saved or sent.
 */
export function ComparisonWorksheet() {
  const [cells, setCells] = useState<Record<string, string>>({});
  const [ryze, setRyze] = useState(""), [other, setOther] = useState("");
  const set = (k: string, v: string) => setCells((c) => ({ ...c, [k]: v }));
  const a = Number(ryze.replace(/[^0-9.]/g, "")) || 0, b = Number(other.replace(/[^0-9.]/g, "")) || 0;
  const field = "w-full rounded-lg border border-slate-300 bg-white px-2 py-1.5 text-sm";
  return (
    <div className="space-y-3 rounded-2xl border border-slate-200 bg-white p-4">
      <div className="grid grid-cols-2 gap-2 text-sm font-semibold text-slate-700">
        <label>Ryze proposal $<input inputMode="decimal" value={ryze} onChange={(e) => setRyze(e.target.value)} className={`${field} mt-1`} /></label>
        <label>Other proposal $<input inputMode="decimal" value={other} onChange={(e) => setOther(e.target.value)} className={`${field} mt-1`} /></label>
      </div>
      {a > 0 && b > 0 && <p className="rounded-xl bg-slate-50 px-3 py-2 text-sm text-slate-800">Difference: <b>{Math.abs(a - b).toLocaleString("en-US", { style: "currency", currency: "USD" })}</b> {a > b ? "(Ryze is higher)" : a < b ? "(Ryze is lower)" : ""}</p>}
      <div className="space-y-2">
        {ROWS.map((r) => (
          <div key={r} className="rounded-xl border border-slate-100 p-2">
            <p className="mb-1 text-xs font-bold uppercase tracking-wide text-slate-500">{r}</p>
            <div className="grid grid-cols-2 gap-2">
              <input value={cells[`r:${r}`] ?? ""} onChange={(e) => set(`r:${r}`, e.target.value)} placeholder="Ryze" className={field} aria-label={`${r}, Ryze`} />
              <input value={cells[`o:${r}`] ?? ""} onChange={(e) => set(`o:${r}`, e.target.value)} placeholder="Other (or unknown)" className={field} aria-label={`${r}, other proposal`} />
            </div>
          </div>
        ))}
      </div>
      <button type="button" onClick={() => { setCells({}); setRyze(""); setOther(""); }} className="text-sm font-semibold text-slate-500">Clear</button>
    </div>
  );
}
