import Link from "next/link";
import { notFound } from "next/navigation";
import { headers } from "next/headers";
import { db } from "@/lib/db";
import { requireAccess } from "@/lib/auth";
import { assertCustomer } from "@/lib/scope";
import { can } from "@/lib/permissions";
import { usd, date } from "@/lib/format";
import { ContractBody } from "@/components/contract-body";
import { depositWaiverAction, financingApprovedAction, recordDepositAction, sendContractAction, voidContractAction } from "../actions";

const btn = "rounded-md px-3 py-1.5 text-sm font-medium";
const input = "rounded-md border border-slate-300 px-2 py-1.5 text-sm";
const STATUS: Record<string, string> = { draft: "Draft", sent: "Sent, waiting for signature", viewed: "Opened by customer", signed: "Signed", void: "Voided" };

export default async function ContractPage({ params }: { params: Promise<{ id: string }> }) {
  const session = await requireAccess("contracts");
  const { perms } = session;
  const { id } = await params;
  const c = await db.contract.findUnique({ where: { id }, include: { customer: true, quote: true, invoices: { include: { payments: true }, orderBy: { createdAt: "asc" } },
    opportunity: { include: { stage: true, job: true } } } });
  if (!c) notFound();
  await assertCustomer(session, c.customerId);
  const edit = can(perms, "contracts", "edit");
  const paid = c.invoices.filter((i) => i.kind === "deposit").reduce((s, i) => s + Number(i.paid), 0);
  const link = c.publicToken ? `/c/${c.publicToken}` : null;
  const host = (await headers()).get("host") ?? "ryzecrm.netlify.app";
  const today = new Date().toLocaleDateString("en-CA", { timeZone: "America/Phoenix" });
  return (
    <div className="max-w-4xl space-y-5">
      <div className="flex flex-wrap gap-3 justify-between items-start">
        <div>
          <p className="text-sm text-slate-500">Contract #{c.number} · <Link href={`/customers/${c.customerId}`} className="text-violet-700 hover:underline">{c.customer.displayName}</Link>
            {" · "}<Link href={`/quotes/${c.quoteId}`} className="text-violet-700 hover:underline">Quote #{c.quote.number}</Link></p>
          <h1 className="text-2xl font-bold text-slate-900">{c.title}</h1>
          <p className="text-sm text-slate-600 mt-1">Status: <b>{STATUS[c.status] ?? c.status}</b>
            {c.sentAt && ` · Sent ${date(c.sentAt)}`}{c.viewedAt && ` · Opened ${date(c.viewedAt)}`}{c.signedAt && ` · Signed ${date(c.signedAt)} by ${c.signerName}`}</p>
          {c.opportunity && <p className="text-sm text-slate-600">Sales stage: <b>{c.opportunity.stage.name}</b>
            {c.opportunity.job && <> · Project <Link href="/production" className="text-violet-700 hover:underline">#{c.opportunity.job.number}</Link></>}</p>}
        </div>
        <div className="flex flex-wrap gap-2">
          {link && <a href={link} target="_blank" className={`${btn} border border-slate-300`}>Customer view</a>}
          {edit && ["draft", "sent", "viewed"].includes(c.status) && (
            <form action={sendContractAction}><input type="hidden" name="contractId" value={c.id} />
              <button className={`${btn} bg-violet-700 text-white`}>{c.publicToken ? "Re-share signing link" : "Send for signature"}</button></form>)}
        </div>
      </div>

      {link && c.status !== "signed" && c.status !== "void" && (
        <div className="rounded-md bg-violet-50 border border-violet-200 px-4 py-3 text-sm text-violet-900">
          Send the customer this signing link by text or email: <span className="font-mono break-all select-all">{`https://${host}${link}`}</span>
        </div>)}

      {c.status === "signed" && (
        <section className="bg-white rounded-xl border border-slate-200 p-4 space-y-3">
          <h2 className="font-semibold text-slate-900">Next step</h2>
          {c.paymentMethod === "financing" && !c.financingApprovedAt && (
            <div className="flex flex-wrap gap-3 items-center text-sm">
              <span>Waiting on GoodLeap financing approval.</span>
              {edit && <form action={financingApprovedAction}><input type="hidden" name="contractId" value={c.id} />
                <button className={`${btn} bg-green-700 text-white`}>Mark financing approved</button></form>}
            </div>)}
          <p className="text-sm">Deposit due: <b>{usd(c.depositAmount, 2)}</b> · Received: <b>{usd(paid, 2)}</b></p>
          {paid >= Number(c.depositAmount) && paid > 0 ? (
            <p className="text-sm text-green-800">Deposit received. The deal is Closed Won and the project is in the production pipeline.</p>
          ) : can(perms, "financials", "create") ? (
            <form action={recordDepositAction} className="flex flex-wrap gap-2 items-end">
              <input type="hidden" name="contractId" value={c.id} />
              <label className="text-xs text-slate-600">Amount<input name="amount" defaultValue={Math.max(Number(c.depositAmount) - paid, 0).toFixed(2)} className={`${input} block w-28`} /></label>
              <label className="text-xs text-slate-600">Method<select name="method" className={`${input} block`} defaultValue={c.paymentMethod === "financing" ? "goodleap" : "card"}>
                <option value="goodleap">GoodLeap</option><option value="card">Card</option><option value="ach">Bank transfer</option><option value="check">Check</option><option value="cash">Cash</option></select></label>
              <label className="text-xs text-slate-600">Date<input type="date" name="receivedAt" defaultValue={today} className={`${input} block`} /></label>
              <label className="text-xs text-slate-600">Reference<input name="reference" placeholder="Check #, transaction ID" className={`${input} block w-44`} /></label>
              <button className={`${btn} bg-green-700 text-white`}>Record deposit</button>
            </form>
          ) : <p className="text-sm text-slate-500">The office records the deposit.</p>}
          <p className="text-xs text-slate-500">Recording the deposit marks the deal Closed Won and creates the project in the production pipeline.</p>
          {!(paid > 0) && c.depositWaiver === "pending" && (
            <div className="rounded-md border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-900 flex flex-wrap items-center gap-3">
              <span className="flex-1">No deposit: the rep asked to go ahead without one ({c.depositWaiverReason}). A manager has to approve.</span>
              {can(perms, "quotes", "approve") && <form action={depositWaiverAction} className="flex gap-2"><input type="hidden" name="contractId" value={c.id} />
                <button name="decision" value="approve" className={`${btn} bg-green-700 text-white`}>Approve, no deposit</button>
                <button name="decision" value="reject" className={`${btn} border border-amber-400`}>Deposit still due</button></form>}
            </div>)}
          {c.depositWaiver === "approved" && !(paid > 0) && <p className="text-sm text-green-800">A manager approved going ahead without a deposit ({c.depositWaiverReason}).</p>}
          {c.depositWaiver === "rejected" && !(paid > 0) && <p className="text-sm text-red-700">A manager declined skipping the deposit. It&apos;s still due.</p>}
          {edit && !(paid > 0) && !c.depositWaiver && (
            <details className="text-sm"><summary className="cursor-pointer text-slate-600">No deposit? Ask a manager</summary>
              <form action={depositWaiverAction} className="mt-2 flex flex-wrap gap-2 items-end"><input type="hidden" name="contractId" value={c.id} />
                <input name="reason" required placeholder="Why no deposit?" className={`${input} w-72`} /><button className={`${btn} border border-slate-300`}>Send for approval</button></form>
              <p className="mt-1 text-xs text-slate-500">Every project puts a deposit down ({usd(c.depositAmount, 2)}), financed ones too. The deal stays at its stage until a manager approves.</p></details>)}
          {c.invoices.length > 0 && <ul className="text-sm text-slate-600">{c.invoices.flatMap((i) => i.payments.map((p) =>
            <li key={p.id}>{date(p.receivedAt)}: {usd(p.amount, 2)} by {p.method}{p.reference ? ` (${p.reference})` : ""} · invoice #{i.number}</li>))}</ul>}
        </section>
      )}

      <article className="bg-white rounded-xl border border-slate-200 p-5">
        <ContractBody c={c} />
        {c.signature && (
          <div className="mt-5 border-t border-slate-200 pt-4 text-sm">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={c.signature} alt={`Signature of ${c.signerName}`} className="h-20 bg-white" />
            <p className="text-slate-600">Signed by {c.signerName} on {c.signedAt?.toLocaleString("en-US", { timeZone: "America/Phoenix" })}{c.signerIp ? ` from ${c.signerIp}` : ""}</p>
          </div>
        )}
      </article>

      {can(perms, "contracts", "delete") && c.status !== "void" && !c.opportunity?.job && (
        <details className="text-sm"><summary className="cursor-pointer text-red-700">Void this contract</summary>
          <form action={voidContractAction} className="mt-2 flex gap-2"><input type="hidden" name="contractId" value={c.id} />
            <input name="reason" placeholder="Reason" className={input} /><button className={`${btn} border border-red-300 text-red-700`}>Void</button></form>
        </details>)}
    </div>
  );
}
