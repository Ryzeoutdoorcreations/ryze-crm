"use client";
import { useTransition } from "react";
import { useRouter } from "next/navigation";
import { BY_REP, PAYOUT_REP_COOKIE } from "@/lib/payout-sort";

/** "Sort" on Commissions & sub pay: newest job, by sales rep, or one rep only. Kept for 12 hours on this device. */
export function PayoutRepSort({ reps, value }: { reps: { id: string; name: string }[]; value: string }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const pick = (v: string) => {
    document.cookie = `${PAYOUT_REP_COOKIE}=${encodeURIComponent(v)}; path=/; max-age=${v ? 43200 : 0}; samesite=lax`;
    start(() => router.refresh());
  };
  return (
    <div className="flex flex-wrap items-center gap-2 text-sm">
      <label className="flex items-center gap-2 text-slate-600">Sort
        <select key={value} defaultValue={value} onChange={(e) => pick(e.target.value)} disabled={pending}
          className={`min-h-11 rounded-md border bg-white px-3 py-2 text-base font-medium text-slate-900 sm:text-sm ${value ? "border-violet-500" : "border-slate-300"}`}>
          <option value="">Newest job first</option>
          <option value={BY_REP}>By sales rep (A–Z)</option>
          <optgroup label="Show one rep">{reps.map((r) => <option key={r.id} value={r.id}>{r.name}</option>)}</optgroup>
        </select>
      </label>
      {value && value !== BY_REP && <button type="button" onClick={() => pick("")} disabled={pending} className="min-h-11 px-2 text-violet-700 hover:underline">Show everyone</button>}
    </div>
  );
}
