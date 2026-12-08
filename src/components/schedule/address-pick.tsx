"use client";
import { useEffect, useRef, useState } from "react";

export type AddressOption = { id: string; label: string; street: string; city: string; zip: string };

/**
 * Which of the customer's addresses the sales visit is at (shown when they have two or more). Picking one also
 * updates the form's street/city/zip, so the Open slots picker and the booking map follow the right address.
 */
export function AddressPick({ options, initial, className }: { options: AddressOption[]; initial?: string; className?: string }) {
  const [id, setId] = useState(initial ?? options[0]?.id ?? "");
  const ref = useRef<HTMLSelectElement>(null);
  useEffect(() => {
    const form = ref.current?.closest("form");
    const o = options.find((x) => x.id === id);
    if (!form || !o) return;
    const set = (name: string, v: string, ev: string) => {
      const el = form.elements.namedItem(name) as HTMLInputElement | null;
      if (el && el.value !== v) { el.value = v; el.dispatchEvent(new Event(ev, { bubbles: true })); }
    };
    set("zip", o.zip, "change"); set("street", o.street, "change"); set("city", o.city, "input");
  }, [id, options]);
  return (
    <select ref={ref} name="propertyId" value={id} onChange={(e) => setId(e.target.value)} className={className}>
      {options.map((o) => <option key={o.id} value={o.id}>{o.label}</option>)}
    </select>
  );
}
