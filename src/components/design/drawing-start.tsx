"use client";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { CustomerPicker, type PickedCustomer } from "./customer-picker";

/** Site drawings start from a client: pick one, then the drawing form picks the property. */
export function DrawingStart({ search }: { search: (q: string) => Promise<PickedCustomer[]> }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  if (!open) return <button type="button" onClick={() => setOpen(true)} className="min-h-12 w-full rounded-xl bg-slate-900 px-4 text-base font-semibold text-white">Start a site drawing</button>;
  return <CustomerPicker search={search} autoFocus placeholder="Which client? Search by name, phone or address" onPick={(c) => router.push(`/drawings/new?customer=${encodeURIComponent(c.id)}`)} />;
}
