"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useRef, useState, useTransition } from "react";
import { AddressFields } from "@/components/address-fields";
import { PhoneLabelList } from "@/components/phone-label-list";
import type { SamePerson } from "@/lib/customer-add";
import { addCustomerAction } from "./actions";

const input = "w-full rounded-lg border border-slate-300 px-3 py-2.5 text-base";

/** Sent by hand rather than as a form action, so what was typed stays put when there's an error or a possible match. */
export function AddCustomerForm({ sources, lookup }: { sources: { id: string; name: string }[]; lookup: boolean }) {
  const router = useRouter();
  const form = useRef<HTMLFormElement>(null);
  const [busy, start] = useTransition();
  const [error, setError] = useState(""), [same, setSame] = useState<SamePerson[]>([]);
  const save = (anyway: boolean) => {
    if (!form.current?.reportValidity()) return;
    const data = new FormData(form.current);
    start(async () => {
      setError("");
      const res = await addCustomerAction(data, anyway);
      if ("id" in res) {
        window.scrollTo(0, 0); // so the new page opens at its top, where it says they were added
        router.push(`/customers/${res.id}?added=1`);
        return;
      }
      setError("error" in res ? res.error : "");
      setSame("same" in res ? res.same : []);
    });
  };
  return (
    <form ref={form} data-tour="customer-form" onChange={() => same.length && setSame([])} onSubmit={(e) => { e.preventDefault(); if (!busy) save(false); }}
      className="grid grid-cols-1 gap-3 rounded-xl border border-slate-200 bg-white p-4 sm:grid-cols-2 [&>*]:min-w-0">
      <input name="firstName" placeholder="First name" aria-label="First name" autoComplete="off" required data-autofocus className={input} />
      <input name="lastName" placeholder="Last name" aria-label="Last name" autoComplete="off" className={input} />
      <input name="phone" placeholder="Phone" aria-label="Phone" inputMode="tel" autoComplete="off" className={input} />
      <input name="email" placeholder="Email" aria-label="Email" type="email" autoComplete="off" className={input} />
      <input name="phone2" placeholder="2nd phone (optional)" aria-label="2nd phone" inputMode="tel" autoComplete="off" className={input} />
      <input name="phone2Label" placeholder="Whose? (Spouse, Work…)" aria-label="Whose 2nd phone" list="phone2-labels" autoComplete="off" className={input} />
      <PhoneLabelList />
      <AddressFields lookup={lookup} inputClass={input} />
      <select name="sourceId" defaultValue="" aria-label="How they found us" className={`${input} sm:col-span-2`}>
        <option value="">How did they find us? (optional)</option>
        {sources.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
      </select>
      <textarea name="notes" rows={2} placeholder="Notes (optional)" aria-label="Notes" className={`${input} sm:col-span-2`} />
      {error && <p role="alert" className="rounded-md border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-800 sm:col-span-2">{error}</p>}
      {same.length > 0 ? (
        <div role="alert" className="space-y-3 rounded-xl border border-amber-300 bg-amber-50 p-4 text-sm text-amber-900 sm:col-span-2">
          <p className="font-semibold">They may already be in RyzeOS. Tap to open:</p>
          <ul className="space-y-2">{same.map((s) => (
            <li key={s.id}><Link href={`/customers/${s.id}`} className="flex items-center justify-between gap-3 rounded-lg border border-amber-200 bg-white px-3 py-2.5">
              <span className="min-w-0"><span className="block truncate font-semibold text-slate-900">{s.name}</span>
                <span className="block truncate text-slate-500">{[s.why, s.detail].filter(Boolean).join(" · ")}</span></span><span aria-hidden>›</span></Link></li>))}</ul>
          <button type="button" disabled={busy} onClick={() => save(true)} className="w-full rounded-lg border border-slate-300 bg-white px-4 py-2.5 font-medium text-slate-800 disabled:opacity-60">
            {busy ? "Saving…" : "Different person, add anyway"}</button>
        </div>
      ) : (
        <button disabled={busy} className="rounded-lg bg-violet-700 px-4 py-3 font-semibold text-white disabled:opacity-60 sm:col-span-2 sm:justify-self-start sm:px-8">{busy ? "Saving…" : "Add customer"}</button>
      )}
    </form>
  );
}
