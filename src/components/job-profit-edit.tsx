"use client";
import { useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { addJobExpenseAction, deleteJobExpenseAction, setJobFeeAction } from "@/app/(app)/jobs/profit-actions";

const input = "block w-full rounded-md border border-slate-300 px-3 py-2 text-base sm:text-sm";
const btn = "rounded-md px-4 py-2.5 text-sm font-medium";
const usd = (n: number) => `$${n.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const today = () => new Date().toLocaleDateString("en-CA", { timeZone: "America/Phoenix" });

/** Profit card: enter the dealer fee by hand or pick the plan (David 2026-12-20). Saved on the quote, so Payouts uses it too. */
export function DealerFeeEditor({ jobId, plans, plan, feePct, financedAmount, lender }: {
  jobId: string; plans: { name: string; fee: number }[]; plan: string | null; feePct: number | null; financedAmount: number; lender: string;
}) {
  const box = useRef<HTMLDetailsElement>(null);
  const router = useRouter();
  const [pick, setPick] = useState(plan ?? "");
  const [pct, setPct] = useState(feePct === null ? "" : String(feePct));
  const [error, setError] = useState<string | null>(null);
  const [busy, start] = useTransition();
  const goodleap = lender === "GoodLeap";
  const n = Number(pct.replace(/[%\s]/g, ""));
  const preview = pct.trim() && Number.isFinite(n) ? Math.round(n * financedAmount) / 100 : null;
  const reset = () => { setPick(plan && plans.some((p) => p.name === plan) ? plan : ""); setPct(feePct === null ? "" : String(feePct)); setError(null); };
  const save = () => start(async () => {
    const r = await setJobFeeAction(jobId, { plan: pick || null, pct });
    if (r.error) { setError(r.error); return; }
    box.current?.removeAttribute("open");
    router.refresh();
  });
  return (
    <details ref={box} className="confirm-pop inline-block" onToggle={(e) => { if (e.currentTarget.open) reset(); }}>
      <summary className="cursor-pointer text-xs font-medium text-violet-700 underline">{feePct === null ? "Enter fee" : "Change fee"}</summary>
      <div className="confirm-pop-panel space-y-3 rounded-2xl border border-slate-200 bg-white p-5 text-sm shadow-xl" role="dialog">
        <h3 className="font-semibold text-slate-900">{goodleap ? "GoodLeap" : lender} dealer fee</h3>
        {goodleap && plans.length > 0 && (
          <label className="block text-xs text-slate-600">Customer&apos;s plan
            <select value={pick} onChange={(e) => { setPick(e.target.value); const p = plans.find((x) => x.name === e.target.value); if (p) setPct(String(p.fee)); }} className={input}>
              <option value="">Pick the plan, or type the fee below</option>
              {plans.map((p) => <option key={p.name} value={p.name}>{p.name} · fee {p.fee}%</option>)}
            </select></label>
        )}
        <label className="block text-xs text-slate-600">Dealer fee %
          <input inputMode="decimal" value={pct} onChange={(e) => { setPct(e.target.value); setPick(""); }} placeholder="e.g. 9.25" className={input} /></label>
        <p className="text-xs text-slate-500">
          {preview !== null ? <>That&apos;s <b>{usd(preview)}</b> on {usd(financedAmount)} financed.</> : <>Taken as a % of the amount financed ({usd(financedAmount)}).</>}
          {" "}Leave it blank to clear it. Commission on Payouts uses this fee too.
        </p>
        {error && <p className="rounded-md bg-red-50 px-3 py-2 text-xs text-red-800">{error}</p>}
        <div className="flex gap-2">
          <button type="button" disabled={busy} onClick={save} className={`${btn} bg-violet-700 text-white disabled:opacity-60`}>{busy ? "Saving…" : "Save fee"}</button>
          <button type="button" onClick={() => box.current?.removeAttribute("open")} className={`${btn} border border-slate-300 text-slate-700`}>Cancel</button>
        </div>
      </div>
    </details>
  );
}

/** Profit card: add an extra cost to the job (dump fee, rental, permit, …). */
export function AddExpense({ jobId }: { jobId: string }) {
  const box = useRef<HTMLDetailsElement>(null);
  const router = useRouter();
  const [title, setTitle] = useState("");
  const [total, setTotal] = useState("");
  const [date, setDate] = useState(today());
  const [error, setError] = useState<string | null>(null);
  const [busy, start] = useTransition();
  const save = () => start(async () => {
    const r = await addJobExpenseAction(jobId, { title, total, date });
    if (r.error) { setError(r.error); return; }
    box.current?.removeAttribute("open");
    router.refresh();
  });
  return (
    <details ref={box} className="confirm-pop inline-block" onToggle={(e) => { if (e.currentTarget.open) { setTitle(""); setTotal(""); setDate(today()); setError(null); } }}>
      <summary className="cursor-pointer text-xs font-medium text-violet-700 underline">+ Add expense</summary>
      <div className="confirm-pop-panel space-y-3 rounded-2xl border border-slate-200 bg-white p-5 text-sm shadow-xl" role="dialog">
        <h3 className="font-semibold text-slate-900">Add an expense to this job</h3>
        <label className="block text-xs text-slate-600">What it&apos;s for
          <input value={title} onChange={(e) => setTitle(e.target.value)} placeholder="e.g. Dump fee, equipment rental, permit" className={input} /></label>
        <div className="grid grid-cols-2 gap-2">
          <label className="block text-xs text-slate-600">Amount $
            <input inputMode="decimal" value={total} onChange={(e) => setTotal(e.target.value)} placeholder="0.00" className={input} /></label>
          <label className="block text-xs text-slate-600">Date
            <input type="date" value={date} onChange={(e) => setDate(e.target.value)} className={input} /></label>
        </div>
        {error && <p className="rounded-md bg-red-50 px-3 py-2 text-xs text-red-800">{error}</p>}
        <div className="flex gap-2">
          <button type="button" disabled={busy} onClick={save} className={`${btn} bg-violet-700 text-white disabled:opacity-60`}>{busy ? "Saving…" : "Add expense"}</button>
          <button type="button" onClick={() => box.current?.removeAttribute("open")} className={`${btn} border border-slate-300 text-slate-700`}>Cancel</button>
        </div>
      </div>
    </details>
  );
}

export function DeleteExpense({ id, title }: { id: string; title: string }) {
  const box = useRef<HTMLDetailsElement>(null);
  const router = useRouter();
  const [error, setError] = useState<string | null>(null);
  const [busy, start] = useTransition();
  const remove = () => start(async () => {
    const r = await deleteJobExpenseAction(id);
    if (r.error) { setError(r.error); return; }
    box.current?.removeAttribute("open");
    router.refresh();
  });
  return (
    <details ref={box} className="confirm-pop inline-block" onToggle={() => setError(null)}>
      <summary className="cursor-pointer px-1 text-sm" aria-label={`Remove ${title}`}>🗑</summary>
      <div className="confirm-pop-panel space-y-3 rounded-2xl border border-slate-200 bg-white p-5 text-sm shadow-xl" role="dialog">
        <p className="text-slate-800">Remove the expense <b>{title}</b> from this job?</p>
        {error && <p className="rounded-md bg-red-50 px-3 py-2 text-xs text-red-800">{error}</p>}
        <div className="flex gap-2">
          <button type="button" disabled={busy} onClick={remove} className={`${btn} bg-red-700 text-white disabled:opacity-60`}>{busy ? "Removing…" : "Remove"}</button>
          <button type="button" onClick={() => box.current?.removeAttribute("open")} className={`${btn} border border-slate-300 text-slate-700`}>Keep it</button>
        </div>
      </div>
    </details>
  );
}
