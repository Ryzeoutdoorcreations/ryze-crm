"use client";
import { useRouter } from "next/navigation";
import { useTransition } from "react";

/** Top of New event: pick one we've done before and everything but the days fills in. */
export function SameEventPicker({ events, value }: { events: { id: string; name: string; hint: string }[]; value: string }) {
  const router = useRouter();
  const [busy, start] = useTransition();
  return (
    <label className="block rounded-xl border border-slate-200 bg-white p-4 text-sm font-medium text-slate-700">Same event as before?
      <select value={value} disabled={busy} onChange={(e) => { const id = e.target.value; start(() => router.replace(id ? `/events/new?from=${id}` : "/events/new")); }}
        className="mt-1 block w-full rounded-lg border border-slate-300 bg-white px-3 py-2.5 text-base disabled:opacity-60 sm:text-sm">
        <option value="">No, it&apos;s a new event</option>
        {events.map((e) => <option key={e.id} value={e.id}>{e.name}{e.hint ? ` · ${e.hint}` : ""}</option>)}
      </select>
    </label>
  );
}
