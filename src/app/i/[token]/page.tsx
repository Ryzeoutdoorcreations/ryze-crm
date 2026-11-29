import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { loadInvoice } from "@/lib/invoice-view";
import { InvoiceDocument } from "@/components/invoice-document";
import { PrintButton } from "@/components/print-button";
import { usd } from "@/lib/format";

export const metadata: Metadata = { title: "Your Ryze invoice", robots: { index: false, follow: false } };

/** The customer's invoice: what they're getting, what they owe and when, and how to pay. Printable / save as PDF. */
export default async function PublicInvoice({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const inv = await loadInvoice({ publicToken: token });
  if (!inv || inv.status === "draft") notFound();
  const owing = inv.status !== "void" && Number(inv.balance) > 0;
  const dueNow = inv.rows.find((r) => !r.done && !/GoodLeap/.test(r.label));
  return (
    <main className="min-h-screen bg-[#ecebe7] px-4 py-6 print:bg-white print:p-0">
      <div className="mx-auto max-w-3xl space-y-4">
        {inv.status === "void" && <div className="rounded-2xl bg-slate-200 p-4 text-slate-700">This invoice was cancelled. Please contact us with any questions.</div>}
        {owing && dueNow && (
          <div className="rounded-2xl bg-violet-700 p-5 text-white print:hidden">
            <p className="text-sm text-white/80">{dueNow.label}</p>
            <p className="text-3xl font-bold tabular-nums">{dueNow.note.endsWith("due now") ? dueNow.note.replace(" due now", "") : usd(dueNow.amount, 2)}</p>
            <p className="mt-1 text-sm text-white/90">{dueNow.note.endsWith("due now") ? "Due now" : dueNow.note}</p>
          </div>
        )}
        <InvoiceDocument inv={inv} />
        {owing && (
          <section className="rounded-2xl bg-white p-5 text-sm text-slate-700">
            <h2 className="font-semibold text-slate-900">How to pay</h2>
            <ul className="mt-2 list-disc space-y-1 pl-5">
              <li>Credit card: your Ryze rep or our office can take it, in person or over the phone.</li>
              <li>Check: made out to <b>Ryze Outdoor Creations</b>, with invoice #{inv.number} on the memo line.</li>
              {inv.financed && <li>GoodLeap: your financed amount is paid by GoodLeap after your project is complete. Nothing to send for that part.</li>}
            </ul>
          </section>
        )}
        <div className="flex justify-center print:hidden"><PrintButton label="Print or save as PDF" /></div>
        <p className="pb-4 text-center text-xs text-slate-500 print:hidden">Ryze Outdoor Creations · Arizona</p>
      </div>
    </main>
  );
}
