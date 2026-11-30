import Link from "next/link";
import { notFound } from "next/navigation";
import { requireAccess } from "@/lib/auth";
import { can } from "@/lib/permissions";
import { assertCustomer } from "@/lib/scope";
import { date, usd } from "@/lib/format";
import { INVOICE_KINDS, PAYMENT_METHODS } from "@/lib/invoices";
import { invoiceToken, loadInvoice } from "@/lib/invoice-view";
import { InvoiceDocument } from "@/components/invoice-document";
import { PrintButton } from "@/components/print-button";
import { CopyLink } from "@/components/copy-link";
import { emailInvoiceAction, recordPaymentAction, sendInvoiceAction, voidInvoiceAction } from "../actions";
import { emailReady } from "@/lib/email";

const input = "rounded-md border border-slate-300 px-2 py-1.5 text-sm block";
const btn = "rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-medium text-slate-700";

export default async function InvoicePage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ ok?: string; error?: string }> }) {
  const session = await requireAccess("financials");
  const { perms } = session;
  const { id } = await params;
  const sp = await searchParams;
  const inv = await loadInvoice({ id });
  if (!inv) notFound();
  await assertCustomer(session, inv.customerId);
  const open = inv.status !== "void" && Number(inv.balance) > 0;
  const today = new Date().toLocaleDateString("en-CA", { timeZone: "America/Phoenix" });
  const token = inv.status === "draft" || inv.status === "void" ? null : await invoiceToken(inv.id);
  const site = process.env.URL ?? "https://ryzecrm.netlify.app";
  const emailOn = emailReady();
  return (
    <div className="space-y-4 max-w-3xl">
      <div className="flex flex-wrap items-center gap-2 print:hidden">
        <p className="mr-auto text-sm text-slate-500"><Link href={`/customers/${inv.customer.id}`} className="text-violet-700 hover:underline">{inv.customer.displayName}</Link>
          {inv.kind !== "standard" && ` · ${INVOICE_KINDS[inv.kind]} invoice`}
          {inv.job && <> · {can(perms, "production") ? <Link href={`/jobs/${inv.job.id}`} className="text-violet-700 hover:underline">Job #{inv.job.number}</Link> : `Job #${inv.job.number}`}</>}
          {inv.contract && <> · <Link href={`/contracts/${inv.contract.id}`} className="text-violet-700 hover:underline">Contract #{inv.contract.number}</Link></>}
          {inv.jobberUrl && <> · <a href={inv.jobberUrl} target="_blank" rel="noreferrer" className="hover:underline">Imported from Jobber</a></>}</p>
        {token && <a href={`/i/${token}`} target="_blank" className={btn}>Customer view</a>}
        {token && <CopyLink text={`${site}/i/${token}`} className={btn} />}
        <PrintButton className={btn} />
      </div>
      {sp.ok && <p className="rounded-md bg-green-50 border border-green-200 px-4 py-2 text-sm text-green-900 print:hidden">{sp.ok}</p>}
      {sp.error && <p className="rounded-md bg-red-50 border border-red-200 px-4 py-2 text-sm text-red-800 print:hidden">{sp.error}</p>}

      <InvoiceDocument inv={inv} internal />
      {inv.financed && open && <p className="text-xs text-slate-500 print:hidden">When GoodLeap pays, record it below with the method GoodLeap. It isn&apos;t counted as paid before then.</p>}

      {inv.status !== "void" && can(perms, "financials", "edit") && (emailOn || inv.status === "draft") && (
        <div className="flex flex-wrap items-center gap-3 text-sm print:hidden">
          {emailOn && (inv.customer.email
            ? <form action={emailInvoiceAction}><input type="hidden" name="invoiceId" value={inv.id} />
                <button className="rounded-md bg-violet-700 px-3 py-1.5 font-medium text-white">{inv.status === "draft" ? "Email to customer" : "Email again"}</button></form>
            : <span className="text-slate-500">Add an email address on the customer&apos;s page to email this invoice.</span>)}
          {inv.status === "draft" && <form action={sendInvoiceAction}><input type="hidden" name="invoiceId" value={inv.id} />
            <button className="rounded-md border border-slate-300 bg-white px-3 py-1.5 font-medium text-slate-700">Mark as sent</button></form>}
          {inv.status === "draft" && <span className="text-slate-500">{emailOn ? "Mark as sent if you gave it to them another way." : "Use this once the customer has the invoice."}</span>}
        </div>
      )}

      <section className="bg-white rounded-xl border border-slate-200 p-5 space-y-3 print:hidden">
        <h2 className="font-semibold text-slate-900">Record a payment</h2>
        {!open && <p className="text-sm text-slate-500">Nothing is owed on this invoice.</p>}
        {open && can(perms, "financials", "create") && (
          <form action={recordPaymentAction} className="flex flex-wrap items-end gap-2">
            <input type="hidden" name="invoiceId" value={inv.id} />
            <label className="text-xs text-slate-600">Amount<input name="amount" inputMode="decimal" defaultValue={Number(inv.balance).toFixed(2)} required className={`${input} w-28`} /></label>
            <label className="text-xs text-slate-600">Method<select name="method" defaultValue="goodleap" className={input}>{PAYMENT_METHODS.map((m) => <option key={m} value={m}>{m === "goodleap" ? "GoodLeap" : m === "ach" ? "ACH" : m[0].toUpperCase() + m.slice(1)}</option>)}</select></label>
            <label className="text-xs text-slate-600">Received<input type="date" name="receivedAt" defaultValue={today} className={input} /></label>
            <label className="text-xs text-slate-600 grow">Reference<input name="reference" placeholder="Check #, transaction ID…" className={`${input} w-full`} /></label>
            <button className="rounded-md bg-green-700 px-3 py-1.5 text-sm font-medium text-white">Record payment</button>
          </form>
        )}
      </section>

      {inv.status !== "void" && !inv.payments.length && can(perms, "financials", "delete") && (
        <details className="text-sm print:hidden"><summary className="cursor-pointer text-red-700">Void this invoice</summary>
          <form action={voidInvoiceAction} className="mt-2 flex gap-2"><input type="hidden" name="invoiceId" value={inv.id} />
            <input name="reason" placeholder="Reason" className="rounded-md border border-slate-300 px-2 py-1.5" /><button className="rounded-md border border-red-300 px-3 text-red-700">Void</button></form>
        </details>
      )}
    </div>
  );
}
