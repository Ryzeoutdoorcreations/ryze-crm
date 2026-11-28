import Link from "next/link";
import { notFound } from "next/navigation";
import { db } from "@/lib/db";
import { requireAccess } from "@/lib/auth";
import { can } from "@/lib/permissions";
import { assertCustomer } from "@/lib/scope";
import { date, phone, usd } from "@/lib/format";
import { INVOICE_KINDS, INVOICE_STATUS, PAYMENT_METHODS, STATUS_STYLE } from "@/lib/invoices";
import { recordPaymentAction, sendInvoiceAction, voidInvoiceAction } from "../actions";

const input = "rounded-md border border-slate-300 px-2 py-1.5 text-sm block";

export default async function InvoicePage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ ok?: string; error?: string }> }) {
  const session = await requireAccess("financials");
  const { perms } = session;
  const { id } = await params;
  const sp = await searchParams;
  const inv = await db.invoice.findUnique({ where: { id }, include: {
    customer: { select: { id: true, displayName: true, phone: true, email: true, billingStreet1: true, billingCity: true } },
    job: { select: { id: true, number: true, title: true } }, contract: { select: { id: true, number: true, quoteId: true, paymentMethod: true, depositAmount: true, depositWaiver: true } },
    payments: { orderBy: { receivedAt: "asc" } } } });
  if (!inv) notFound();
  await assertCustomer(session, inv.customerId);
  const open = inv.status !== "void" && Number(inv.balance) > 0;
  const today = new Date().toLocaleDateString("en-CA", { timeZone: "America/Phoenix" });
  // A job invoice from a contract: what's due when. GoodLeap only pays after the job is complete and submitted for funding,
  // so its share is never counted as paid until the office records GoodLeap's payment.
  const ct = inv.contract;
  const financed = ct?.paymentMethod === "financing";
  const depositDue = ct && ct.depositWaiver !== "approved" ? Number(ct.depositAmount) : 0;
  const loan = financed ? await db.financingLoan.findFirst({ where: { quoteId: ct!.quoteId }, orderBy: { createdAt: "desc" }, select: { status: true, installCompleteAt: true } }) : null;
  const glPaid = inv.payments.filter((p) => p.method === "goodleap" || p.method === "financing").reduce((s, p) => s + Number(p.amount), 0);
  const custPaid = Number(inv.paid) - glPaid;
  const glShare = Math.max(Number(inv.total) - depositDue, 0);
  const glState = glPaid >= glShare - 0.005 && glShare > 0 ? "Funded ✓" : loan?.installCompleteAt ? `Submitted for funding ${date(loan.installCompleteAt)}` : "Paid by GoodLeap after the job is complete and submitted for funding";
  return (
    <div className="space-y-4 max-w-3xl">
      <div className="flex flex-wrap items-baseline gap-3">
        <h1 className="text-2xl font-bold text-slate-900">Invoice #{inv.number}</h1>
        <span className={`text-xs rounded px-2 py-0.5 ${STATUS_STYLE[inv.status] ?? ""}`}>{INVOICE_STATUS[inv.status] ?? inv.status}</span>
        {inv.kind !== "standard" && <span className="text-sm text-slate-500">{INVOICE_KINDS[inv.kind]}</span>}
        {inv.jobberUrl && <a href={inv.jobberUrl} target="_blank" rel="noreferrer" className="ml-auto text-sm text-slate-500 hover:underline">Imported from Jobber</a>}
      </div>
      {sp.ok && <p className="rounded-md bg-green-50 border border-green-200 px-4 py-2 text-sm text-green-900">{sp.ok}</p>}
      {sp.error && <p className="rounded-md bg-red-50 border border-red-200 px-4 py-2 text-sm text-red-800">{sp.error}</p>}

      <div className="bg-white rounded-xl border border-slate-200 p-5 grid gap-4 sm:grid-cols-2">
        <div className="text-sm space-y-1">
          <p className="text-xs text-slate-500">Customer</p>
          <Link href={`/customers/${inv.customer.id}`} className="font-medium text-slate-900 hover:text-violet-700">{inv.customer.displayName}</Link>
          <p className="text-slate-600">{[inv.customer.billingStreet1, inv.customer.billingCity].filter(Boolean).join(", ")}</p>
          <p className="text-slate-600">{[phone(inv.customer.phone), inv.customer.email].filter(Boolean).join(" · ")}</p>
        </div>
        <div className="text-sm space-y-1">
          <p><span className="text-slate-500">For: </span>{inv.subject}</p>
          {inv.job && <p><span className="text-slate-500">Job: </span>{can(perms, "production") ? <Link href={`/jobs/${inv.job.id}`} className="text-violet-700 hover:underline">#{inv.job.number} {inv.job.title}</Link> : `#${inv.job.number} ${inv.job.title ?? ""}`}</p>}
          {inv.contract && <p><span className="text-slate-500">Contract: </span><Link href={`/contracts/${inv.contract.id}`} className="text-violet-700 hover:underline">#{inv.contract.number}</Link></p>}
          <p><span className="text-slate-500">Issued: </span>{date(inv.issuedAt)} · <span className="text-slate-500">Due: </span>{date(inv.dueAt)}</p>
        </div>
        <div className="sm:col-span-2 grid grid-cols-3 gap-3 border-t border-slate-100 pt-4 text-center">
          <div><p className="text-xs text-slate-500">Total</p><p className="text-lg font-semibold tabular-nums">{usd(inv.total, 2)}</p></div>
          <div><p className="text-xs text-slate-500">Paid</p><p className="text-lg font-semibold tabular-nums text-green-700">{usd(inv.paid, 2)}</p></div>
          <div><p className="text-xs text-slate-500">Balance</p><p className={`text-lg font-semibold tabular-nums ${open ? "text-slate-900" : "text-slate-400"}`}>{usd(inv.balance, 2)}</p></div>
        </div>
      </div>

      {ct && (
        <section className="bg-white rounded-xl border border-slate-200 p-5 text-sm">
          <h2 className="mb-2 font-semibold text-slate-900">What&apos;s due when</h2>
          <table className="w-full"><tbody>
            <tr className="border-t border-slate-100 first:border-0"><td className="py-1.5">Deposit, due at signing</td>
              <td className="py-1.5 text-slate-500">{depositDue <= 0 ? "Waived by a manager" : custPaid >= depositDue - 0.005 ? "Paid ✓" : `${usd(Math.max(depositDue - custPaid, 0), 2)} still due`}</td>
              <td className="py-1.5 text-right tabular-nums">{usd(depositDue, 2)}</td></tr>
            {financed ? (
              <tr className="border-t border-slate-100"><td className="py-1.5">GoodLeap financing</td><td className="py-1.5 text-slate-500">{glState}</td>
                <td className="py-1.5 text-right tabular-nums">{usd(glShare, 2)}</td></tr>
            ) : (
              <tr className="border-t border-slate-100"><td className="py-1.5">Balance, due as set out in the contract</td><td className="py-1.5 text-slate-500">{custPaid - depositDue >= glShare - 0.005 ? "Paid ✓" : ""}</td>
                <td className="py-1.5 text-right tabular-nums">{usd(glShare, 2)}</td></tr>
            )}
          </tbody></table>
          {financed && <p className="mt-2 text-xs text-slate-500">When GoodLeap pays, record it below with the method GoodLeap. It isn&apos;t counted as paid before then.</p>}
        </section>
      )}

      {inv.status === "draft" && can(perms, "financials", "edit") && (
        <form action={sendInvoiceAction} className="flex items-center gap-3 text-sm">
          <input type="hidden" name="invoiceId" value={inv.id} />
          <button className="rounded-md bg-sky-700 px-3 py-1.5 font-medium text-white">Mark as sent</button>
          <span className="text-slate-500">Use this once the customer has the invoice (sending it from the CRM comes with GoodLeap/email).</span>
        </form>
      )}

      <section className="bg-white rounded-xl border border-slate-200 p-5 space-y-3">
        <h2 className="font-semibold text-slate-900">Payments</h2>
        {inv.payments.length ? (
          <table className="w-full text-sm"><tbody>{inv.payments.map((p) => (
            <tr key={p.id} className="border-t border-slate-100 first:border-0"><td className="py-1.5">{date(p.receivedAt)}</td><td className="py-1.5 capitalize">{p.method}</td>
              <td className="py-1.5 text-slate-500">{p.reference}</td><td className="py-1.5 text-right tabular-nums">{usd(p.amount, 2)}</td></tr>))}
          </tbody></table>
        ) : <p className="text-sm text-slate-500">No payments yet.</p>}
        {open && can(perms, "financials", "create") && (
          <form action={recordPaymentAction} className="flex flex-wrap items-end gap-2 border-t border-slate-100 pt-3">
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
        <details className="text-sm"><summary className="cursor-pointer text-red-700">Void this invoice</summary>
          <form action={voidInvoiceAction} className="mt-2 flex gap-2"><input type="hidden" name="invoiceId" value={inv.id} />
            <input name="reason" placeholder="Reason" className="rounded-md border border-slate-300 px-2 py-1.5" /><button className="rounded-md border border-red-300 px-3 text-red-700">Void</button></form>
        </details>
      )}
    </div>
  );
}
