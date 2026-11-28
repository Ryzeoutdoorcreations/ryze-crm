import { createInvoiceAction } from "@/app/(app)/invoices/actions";
import { INVOICE_KINDS } from "@/lib/invoices";

const input = "rounded-md border border-slate-300 px-2 py-1.5 text-sm block";

/** "New invoice" that folds open, for a job page or a client page. */
export function NewInvoiceForm({ customerId, jobId, back, suggested, defaultKind = "progress", open }: {
  customerId: string; jobId?: string | null; back: string; suggested?: number; defaultKind?: string; open?: boolean;
}) {
  return (
    <details open={open} className="rounded-lg border border-violet-200 bg-violet-50/40 px-4 py-3 text-sm">
      <summary className="cursor-pointer font-medium text-violet-800">+ New invoice</summary>
      <form action={createInvoiceAction} className="mt-3 flex flex-wrap items-end gap-2">
        <input type="hidden" name="customerId" value={customerId} />
        {jobId && <input type="hidden" name="jobId" value={jobId} />}
        <input type="hidden" name="back" value={back} />
        <label className="text-xs text-slate-600">Type<select name="kind" defaultValue={defaultKind} className={input}>
          {Object.entries(INVOICE_KINDS).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></label>
        <label className="text-xs text-slate-600">Amount<input name="amount" inputMode="decimal" required placeholder="0.00"
          defaultValue={suggested && suggested > 0 ? suggested.toFixed(2) : undefined} className={`${input} w-32`} /></label>
        <label className="text-xs text-slate-600">Due<input type="date" name="dueAt" className={input} /></label>
        <label className="text-xs text-slate-600 grow">For<input name="subject" placeholder="e.g. Pavers installed, 50% progress" className={`${input} w-full`} /></label>
        <button className="rounded-md bg-violet-700 px-3 py-1.5 font-medium text-white">Create invoice</button>
      </form>
      {suggested !== undefined && <p className="mt-2 text-xs text-slate-500">Still to bill on this job: ${suggested.toFixed(2)}. The invoice starts as a draft.</p>}
    </details>
  );
}
