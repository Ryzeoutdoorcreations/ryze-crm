"use client";
export function PrintButton() {
  return <button onClick={() => window.print()} className="rounded-xl border border-slate-300 bg-white px-4 py-2 text-sm font-semibold text-slate-800">🖨️ Print or save PDF</button>;
}
