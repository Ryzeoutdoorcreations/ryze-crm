import Link from "next/link";
import { deleteQuote } from "@/app/(app)/quotes/actions";
import { deleteInvoiceAction, voidInvoiceAction } from "@/app/(app)/invoices/actions";
import { usd } from "@/lib/format";
import { TrashPop } from "./quick-delete-pop";

/**
 * The small 🗑 on each quote and invoice row of the customer page (David, 2026-12-04). Opens a bottom sheet on phones and a
 * centred box on iPad/desktop (.confirm-pop), and comes back to the customer page afterwards (`back`).
 */
const btn = "rounded-lg px-4 py-2.5 text-sm font-medium";
const panel = "confirm-pop-panel rounded-2xl border border-slate-200 bg-white p-5 text-left text-sm shadow-xl";

const Trash = TrashPop;

export function QuoteQuickDelete({ q, back, contract, job }: {
  q: { id: string; number: number }; back: string;
  /** A contract made from this quote that isn't voided: it has to be voided first. */
  contract?: { id: string; number: number } | null;
  /** A live project made from this quote: the quote can't go. */
  job?: { number: number } | null;
}) {
  return (
    <Trash label={`Delete quote #${q.number}`}>
      {contract ? (
        <div className={panel}>
          <p className="font-medium text-slate-900">Void the contract first</p>
          <p className="mt-1 text-slate-500">Contract #{contract.number} was made from quote #{q.number}. Open it and use &quot;Void this contract&quot; at the bottom, then come back to delete the quote.</p>
          <Link href={`/contracts/${contract.id}`} className={`${btn} mt-3 block w-full border border-slate-300 text-center`}>Open contract #{contract.number}</Link>
        </div>
      ) : job ? (
        <div className={panel}>
          <p className="font-medium text-slate-900">This quote can&apos;t be deleted</p>
          <p className="mt-1 text-slate-500">Project #{job.number} was made from quote #{q.number}, so the quote has to stay.</p>
        </div>
      ) : (
        <form action={deleteQuote} className={panel}>
          <input type="hidden" name="quoteId" value={q.id} /><input type="hidden" name="back" value={back} />
          <p className="font-medium text-slate-900">Delete quote #{q.number}?</p>
          <p className="mt-1 text-slate-500">All its options and line items go with it. This can&apos;t be undone.</p>
          <button className={`${btn} mt-3 w-full bg-red-600 text-white`}>Yes, delete quote #{q.number}</button>
        </form>
      )}
    </Trash>
  );
}

/**
 * Invoices: one with no money on it is deleted right here (Owner/Admin). One with payments is voided instead (it stays on
 * record and can be undone); deleting it for good, payments and all, stays on the invoice page with its type-to-confirm box.
 */
export function InvoiceQuickDelete({ inv, back, mayVoid, mayDelete }: {
  inv: { id: string; number: number; status: string; paid: number }; back: string; mayVoid: boolean; mayDelete: boolean;
}) {
  const hasMoney = inv.paid > 0, isVoid = inv.status === "void";
  const fullDelete = mayDelete && <Link href={`/invoices/${inv.id}#void-delete`} className={`${btn} mt-2 block w-full border border-slate-300 text-center text-slate-700`}>Delete it for good instead…</Link>;
  if (!hasMoney && mayDelete) return (
    <Trash label={`Delete invoice #${inv.number}`}>
      <form action={deleteInvoiceAction} className={panel}>
        <input type="hidden" name="invoiceId" value={inv.id} /><input type="hidden" name="back" value={back} /><input type="hidden" name="quick" value="1" />
        <p className="font-medium text-slate-900">Delete invoice #{inv.number}?</p>
        <p className="mt-1 text-slate-500">No payments are recorded on it. It&apos;s removed from RyzeOS and a copy is kept in the history.</p>
        <label className="mt-3 block text-xs text-slate-600">Reason (optional)
          <input name="reason" maxLength={500} placeholder="Duplicate, made by mistake…" className="mt-1 block w-full rounded-md border border-slate-300 px-3 py-2 text-base sm:text-sm" /></label>
        <button className={`${btn} mt-3 w-full bg-red-600 text-white`}>Yes, delete invoice #{inv.number}</button>
      </form>
    </Trash>
  );
  if (mayVoid && !isVoid) return (
    <Trash label={`Void invoice #${inv.number}`}>
      <form action={voidInvoiceAction} className={panel}>
        <input type="hidden" name="invoiceId" value={inv.id} /><input type="hidden" name="back" value={back} />
        <p className="font-medium text-slate-900">Void invoice #{inv.number}?</p>
        <p className="mt-1 text-slate-500">{hasMoney
          ? <>It has {usd(inv.paid, 2)} in payments, so it&apos;s voided instead of deleted: it stays on record marked void, stops counting anywhere, and you can undo it from the invoice.</>
          : <>It stays on record marked void and stops counting anywhere. You can undo it from the invoice.</>}</p>
        <label className="mt-3 block text-xs text-slate-600">Reason (required)
          <input name="reason" required maxLength={500} placeholder="Duplicate, customer cancelled, refunded…" className="mt-1 block w-full rounded-md border border-slate-300 px-3 py-2 text-base sm:text-sm" /></label>
        <button className={`${btn} mt-3 w-full bg-red-600 text-white`}>Void invoice #{inv.number}</button>
        {fullDelete}
      </form>
    </Trash>
  );
  if (isVoid && hasMoney && mayDelete) return (
    <Trash label={`Delete invoice #${inv.number}`}>
      <div className={panel}>
        <p className="font-medium text-slate-900">Invoice #{inv.number} is already void</p>
        <p className="mt-1 text-slate-500">It still has {usd(inv.paid, 2)} in payments on record. To remove it and its payments for good, use the invoice page (you&apos;ll type the invoice number to confirm).</p>
        {fullDelete}
      </div>
    </Trash>
  );
  return null;
}
