"use client";
/** Opens the browser's print dialog (which can also save a PDF). */
export function PrintButton({ label = "Print", className = "rounded-full border border-slate-300 bg-white px-5 py-2.5 text-sm font-medium text-slate-700" }: { label?: string; className?: string }) {
  return <button type="button" onClick={() => window.print()} className={className}>{label}</button>;
}
