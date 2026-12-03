"use client";
import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { setWorkAddressAction } from "@/app/(app)/customers/[id]/address-actions";

/**
 * Which of the customer's addresses a deal, quote or job is for. Shown only when the customer has more than one.
 * Picking saves straight away (needs signal; with none it says so and puts the old choice back).
 */
export function AddressPicker({ kind, id, value, options, label = "Address", className = "" }: {
  kind: "opportunity" | "quote" | "job"; id: string; value: string | null;
  options: { id: string; label: string }[]; label?: string; className?: string;
}) {
  const router = useRouter();
  const [current, setCurrent] = useState(value ?? "");
  const [error, setError] = useState("");
  const [saved, setSaved] = useState(false);
  const [pending, start] = useTransition();
  if (options.length < 2) return null;

  const pick = (next: string) => {
    const prev = current;
    setCurrent(next); setError(""); setSaved(false);
    start(async () => {
      try {
        const r = await setWorkAddressAction(kind, id, next);
        if (r.error) { setError(r.error); setCurrent(prev); return; }
        setSaved(true);
        router.refresh();
      } catch {
        setError("Couldn't save. Check your signal and try again."); setCurrent(prev);
      }
    });
  };

  return (
    <label className={`block text-sm text-slate-600 ${className}`}>
      <span className="flex items-center gap-2">{label}
        {pending && <span className="text-xs text-slate-400">Saving…</span>}
        {saved && !pending && <span className="text-xs text-green-700">Saved</span>}</span>
      <select value={current} onChange={(e) => pick(e.target.value)} disabled={pending}
        className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-base text-slate-900 sm:text-sm">
        {!current && <option value="">Pick an address</option>}
        {options.map((o) => <option key={o.id} value={o.id}>{o.label}</option>)}
      </select>
      {error && <span className="mt-1 block text-sm text-red-700">{error}</span>}
    </label>
  );
}
