"use client";
import { PrintButton as Print } from "@/components/print-button";

export function PrintButton() {
  return <Print label="🖨️ Print or save PDF" className="rounded-xl border border-slate-300 bg-white px-4 py-2 text-sm font-semibold text-slate-800" />;
}
