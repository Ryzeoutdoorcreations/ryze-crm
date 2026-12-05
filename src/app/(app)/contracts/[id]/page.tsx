import Link from "next/link";
import { emailReady } from "@/lib/email";
import { notFound } from "next/navigation";
import { headers } from "next/headers";
import { db } from "@/lib/db";
import { requireAccess } from "@/lib/auth";
import { assertCustomer } from "@/lib/scope";
import { can } from "@/lib/permissions";
import { usd, date } from "@/lib/format";
import { ContractBody } from "@/components/contract-body";
import { InstallPhotos } from "@/components/photos/install-photos";
import { installPhotoGate } from "@/lib/photos";
import { contractReadiness, depositPercentFor, lastPaymentSwitch, lenderName, otherLenders } from "@/lib/contracts";
import { INVOICE_KINDS, INVOICE_STATUS, STATUS_STYLE } from "@/lib/invoices";
import { depositWaiverAction, financingApprovedAction, financingDeclinedAction, recordDepositAction, scheduleInstallAction, sendContractAction, switchPaymentAction, voidContractAction } from "../actions";

const btn = "rounded-md px-3 py-1.5 text-sm font-medium";
const input = "rounded-md border border-slate-300 px-2 py-1.5 text-sm";
const STATUS: Record<string, string> = { draft: "Draft", sent: "Sent, waiting for signature", viewed: "Opened by customer", signed: "Signed", void: "Voided" };

export default async function ContractPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ ok?: string; error?: string }> }) {
  const sp = await searchParams;
  const session = await requireAccess("contracts");
  const { perms } = session;
  const { id } = await params;
  const c = await db.contract.findUnique({ where: { id }, include: { customer: true, quote: true, invoices: { include: { payments: true }, orderBy: { createdAt: "asc" } },
    opportunity: { include: { stage: true, job: true } } } });
  if (!c) notFound();
  await assertCustomer(session, c.customerId);
  const edit = can(perms, "contracts", "edit");
  const paid = c.invoices.filter((i) => i.status !== "void").reduce((s, i) => s + Number(i.paid), 0);
  const link = c.publicToken ? `/c/${c.publicToken}` : null;
  const host = (await headers()).get("host") ?? "ryzecrm.netlify.app";
  const today = new Date().toLocaleDateString("en-CA", { timeZone: "America/Phoenix" });
  const ready = c.status === "signed" ? await contractReadiness(c.id) : null;
  const gate = ready?.ready && !ready.scheduled ? await installPhotoGate(c.customerId, c.quoteId) : null;
  const installDay = c.installAt?.toLocaleDateString("en-CA", { timeZone: "America/Phoenix" });
  // Switching between card/check and GoodLeap after signing (David, 2026-12-01): what the deposit would become.
  const financed = c.paymentMethod === "financing";
  // The lender didn't approve (David, 2026-12-01): go cash, or try a lender nobody has tried yet.
  const lender = lenderName(c);
  const nextLenders = financed ? ["GoodLeap", ...(await otherLenders())].filter((l) => l !== lender && !c.financingDeclined.includes(l)) : [];
  const switchTo = c.status === "signed" ? await (async () => {
    const method = financed ? "cash" as const : "financing" as const;
    const pct = await depositPercentFor(method);
    const standard = Math.round(Number(c.total) * pct) / 100;
    const deposit = Math.min(Math.max(standard, paid), Number(c.total));
    return { method, pct, standard, deposit, owed: Math.max(deposit - paid, 0) };
  })() : null;
  const switched = c.status === "signed" ? await lastPaymentSwitch(c.id) : null;
  // The customer changed their mind and will pay the deposit after all: the rep takes back the no-deposit request.
  const withdraw = edit && c.depositWaiver ? (
    <form action={depositWaiverAction}><input type="hidden" name="contractId" value={c.id} />
      <button name="decision" value="withdraw" className={`${btn} border border-slate-300 bg-white text-slate-800`}>Customer will pay the deposit: cancel request</button></form>) : null;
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
          {c.status === "signed" && <a href={`/contracts/${c.id}/hic`} target="_blank" className={`${btn} ${c.paymentMethod === "financing" ? "bg-emerald-700 text-white" : "border border-slate-300"}`}
            title="The signed Home Improvement Contract as a PDF: customer, address, price, deposit, amount financed and signature">📄 HIC for GoodLeap (PDF)</a>}
          {edit && ["draft", "sent", "viewed"].includes(c.status) && (
            <form action={sendContractAction}><input type="hidden" name="contractId" value={c.id} />
              <button className={`${btn} bg-violet-700 text-white`}>{(await emailReady()) && c.customer.email ? (c.publicToken ? "Email signing link again" : "Email for signature") : c.publicToken ? "Re-share signing link" : "Send for signature"}</button></form>)}
        </div>
      </div>
      {sp.ok && <p className="rounded-md bg-green-50 border border-green-200 px-4 py-2 text-sm text-green-900">{sp.ok.startsWith("Emailed") ? "✉️" : "✓"} {sp.ok}</p>}
      {sp.error && <p className="rounded-md bg-amber-50 border border-amber-200 px-4 py-2 text-sm text-amber-900">{sp.error}</p>}

      {link && c.status !== "signed" && c.status !== "void" && (
        <div className="rounded-md bg-violet-50 border border-violet-200 px-4 py-3 text-sm text-violet-900">
          Send the customer this signing link by text or email: <span className="font-mono break-all select-all">{`https://${host}${link}`}</span>
        </div>)}

      {c.status === "signed" && (
        <section className="bg-white rounded-xl border border-slate-200 p-4 space-y-3">
          <h2 className="font-semibold text-slate-900">Next step</h2>
          <div className="flex flex-wrap gap-2 items-center text-sm">
            <span className="mr-1">Paying with: <b>{financed ? `${lender} financing` : "Card or check"}</b>
              {financed && (c.financingApprovedAt || ready?.financingOk ? <span className="text-green-700"> · approved</span> : <span className="text-slate-600"> · waiting on {lender} approval</span>)}</span>
            {edit && financed && !c.financingApprovedAt && !ready?.financingOk && <form action={financingApprovedAction}><input type="hidden" name="contractId" value={c.id} />
              <button className={`${btn} bg-green-700 text-white`}>Mark financing approved</button></form>}
            {edit && financed && !c.financingApprovedAt && !ready?.financingOk && (
              <details className="basis-full sm:basis-auto">
                <summary className={`${btn} inline-block cursor-pointer list-none border border-red-300 bg-white text-red-700`}>{lender} didn&apos;t approve</summary>
                <form action={financingDeclinedAction} className="mt-2 space-y-2 rounded-md border border-red-200 bg-red-50 p-3">
                  <input type="hidden" name="contractId" value={c.id} />
                  <p className="font-medium text-slate-900">{lender} didn&apos;t approve. What&apos;s next?</p>
                  <div className="flex flex-wrap gap-2">
                    <button name="next" value="cash" className={`${btn} bg-violet-700 text-white`}>Switch to cash</button>
                    {nextLenders.map((l) => <button key={l} name="next" value={l} className={`${btn} border border-slate-300 bg-white`}>Try {l}</button>)}
                  </div>
                  <p className="text-xs text-slate-600">Cash: the deposit becomes {usd(switchTo?.deposit ?? 0, 2)} ({switchTo?.pct ?? 0}%) and no lender approval is needed.
                    {nextLenders.length ? ` Another lender: the deposit stays the same and that lender has to approve before the install can be booked.` : " To try another lender, add them in Settings > Contracts."}</p>
                </form>
              </details>)}
            {edit && switchTo && (
              <details className="group basis-full sm:basis-auto">
                <summary className={`${btn} inline-block cursor-pointer list-none border border-slate-300 bg-white`}>{financed ? "Change to cash" : "Change to financing"}</summary>
                <form action={switchPaymentAction} className="mt-2 space-y-2 rounded-md border border-slate-300 bg-slate-50 p-3">
                  <input type="hidden" name="contractId" value={c.id} /><input type="hidden" name="method" value={switchTo.method} />
                  <p className="font-medium text-slate-900">Switch this deal to {switchTo.method === "financing" ? "GoodLeap financing" : "card or check"}?</p>
                  <ul className="list-disc space-y-1 pl-5 text-slate-700">
                    <li>The price stays {usd(c.total, 2)}.</li>
                    {c.depositWaiver === "approved" ? <li>A manager already approved going ahead with no deposit. That stays.</li>
                      : paid > switchTo.standard ? <li>{usd(paid, 2)} is already paid, more than the usual {switchTo.pct}% ({usd(switchTo.standard, 2)}). It all counts as the down payment{switchTo.method === "financing" ? `, so GoodLeap finances the other ${usd(Number(c.total) - paid, 2)}` : ""}. Refund any of it outside RyzeOS if the customer asks.</li>
                      : <li>Deposit becomes {usd(switchTo.deposit, 2)} ({switchTo.pct}%).{paid > 0 && switchTo.owed > 0 ? ` ${usd(paid, 2)} is already paid, so ${usd(switchTo.owed, 2)} more is due before the install can be booked.` : ""}</li>}
                    {switchTo.method === "financing" ? <li>GoodLeap has to approve the loan before the install can be booked, and the GoodLeap fee comes out of commission and job profit.</li>
                      : <li>No GoodLeap approval or fee. If the customer started a GoodLeap application, cancel it in GoodLeap.</li>}
                    {c.installAt && <li>The install stays booked for {date(c.installAt)}.</li>}
                  </ul>
                  <input name="reason" placeholder="Why? (optional, e.g. customer paying by card instead)" className={`${input} w-full bg-white`} />
                  <button className={`${btn} bg-violet-700 text-white`}>Yes, change to {switchTo.method === "financing" ? "financing" : "cash"}</button>
                </form>
              </details>)}
          </div>
          {switched && <p className="text-xs text-slate-500">Changed from {switched.from === "financing" ? "GoodLeap financing" : "card/check"} to {switched.to === "financing" ? "GoodLeap financing" : "card/check"} by {switched.by} on {switched.at.toLocaleString("en-US", { timeZone: "America/Phoenix", month: "short", day: "numeric", year: "numeric", hour: "numeric", minute: "2-digit" })}{switched.reason ? ` (${switched.reason})` : ""}.</p>}
          {c.financingDeclined.length > 0 && <p className="text-xs text-red-700">Didn&apos;t approve: {c.financingDeclined.join(", ")}.</p>}
          <p className="text-sm">Deposit due: <b>{usd(c.depositAmount, 2)}</b> · Paid so far: <b>{usd(paid, 2)}</b></p>
          {ready && (
            <ol className="grid gap-2 text-sm sm:grid-cols-4">
              {([["Signed", true], ["Deposit in", ready.depositOk], ["Financing approved", ready.financingOk || c.paymentMethod !== "financing"], ["Install date picked", ready.scheduled]] as const)
                .filter(([t]) => t !== "Financing approved" || c.paymentMethod === "financing")
                .map(([t, ok]) => <li key={t} className={`rounded-md border px-3 py-2 ${ok ? "border-green-200 bg-green-50 text-green-800" : "border-slate-200 text-slate-600"}`}>{ok ? "✓" : "○"} {t}</li>)}
            </ol>)}
          {ready?.ready && edit && gate && !ready.scheduled && <InstallPhotos customerId={c.customerId} have={gate.have} need={gate.need} requirements={gate.requirements} missing={gate.missing} designs={gate.designs} />}
          {ready?.ready && edit && (
            <form action={scheduleInstallAction} className="flex flex-wrap items-end gap-2 rounded-md border border-violet-200 bg-violet-50 px-3 py-2">
              <input type="hidden" name="contractId" value={c.id} />
              <label className="text-xs text-slate-700">Install date<input type="date" name="day" required min={today} defaultValue={installDay} className={`${input} block bg-white`} /></label>
              <button disabled={!ready.scheduled && !gate?.ok} className={`${btn} bg-violet-700 text-white disabled:opacity-40`}>{ready.scheduled ? "Move install date" : "Schedule install"}</button>
              <span className="text-xs text-slate-600">{ready.scheduled ? `Install is on ${date(c.installAt)}. ` : ""}Picking the date marks the deal Closed Won and puts the project in production as Scheduled By Rep.</span>
            </form>)}
          {ready?.ready && !edit && !ready.scheduled && <p className="text-sm text-slate-600">Ready to schedule: the rep picks the install date with the customer.</p>}
          {paid >= Number(c.depositAmount) && paid > 0 ? (
            <p className="text-sm text-green-800">Deposit received.</p>
          ) : can(perms, "financials", "create") ? (
            <form action={recordDepositAction} className="flex flex-wrap gap-2 items-end">
              <input type="hidden" name="contractId" value={c.id} />
              <label className="text-xs text-slate-600">Amount<input name="amount" defaultValue={Math.max(Number(c.depositAmount) - paid, 0).toFixed(2)} className={`${input} block w-28`} /></label>
              <label className="text-xs text-slate-600">Method<select name="method" className={`${input} block`} defaultValue="card">
                <option value="goodleap">GoodLeap</option><option value="card">Card</option><option value="ach">Bank transfer</option><option value="check">Check</option><option value="cash">Cash</option></select></label>
              <label className="text-xs text-slate-600">Date<input type="date" name="receivedAt" defaultValue={today} className={`${input} block`} /></label>
              <label className="text-xs text-slate-600">Reference<input name="reference" placeholder="Check #, transaction ID" className={`${input} block w-44`} /></label>
              <button className={`${btn} bg-green-700 text-white`}>Record deposit</button>
            </form>
          ) : <p className="text-sm text-slate-500">The office records the deposit.</p>}
          <p className="text-xs text-slate-500">Once the deposit is in{c.paymentMethod === "financing" ? ` and ${lender} approves the financing` : ""}, the deal moves to Schedule Install. Picking the install date creates the project in production.</p>
          {!(paid > 0) && c.depositWaiver === "pending" && (
            <div className="rounded-md border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-900 flex flex-wrap items-center gap-3">
              <span className="flex-1">No deposit: the rep asked to go ahead without one ({c.depositWaiverReason}). A manager has to approve.</span>
              {can(perms, "quotes", "approve") && <form action={depositWaiverAction} className="flex gap-2"><input type="hidden" name="contractId" value={c.id} />
                <button name="decision" value="approve" className={`${btn} bg-green-700 text-white`}>Approve, no deposit</button>
                <button name="decision" value="reject" className={`${btn} border border-amber-400`}>Deposit still due</button></form>}
              {withdraw}
            </div>)}
          {c.depositWaiver === "approved" && !(paid > 0) && <div className="flex flex-wrap items-center gap-3 text-sm"><p className="flex-1 text-green-800">A manager approved going ahead without a deposit ({c.depositWaiverReason}).</p>{withdraw}</div>}
          {c.depositWaiver === "rejected" && !(paid > 0) && <div className="flex flex-wrap items-center gap-3 text-sm"><p className="flex-1 text-red-700">A manager declined skipping the deposit. It&apos;s still due.</p>{withdraw}</div>}
          {edit && !(paid > 0) && !c.depositWaiver && (
            <details className="text-sm"><summary className="cursor-pointer text-slate-600">No deposit? Ask a manager</summary>
              <form action={depositWaiverAction} className="mt-2 flex flex-wrap gap-2 items-end"><input type="hidden" name="contractId" value={c.id} />
                <input name="reason" required placeholder="Why no deposit?" className={`${input} w-72`} /><button className={`${btn} border border-slate-300`}>Send for approval</button></form>
              <p className="mt-1 text-xs text-slate-500">Every project puts a deposit down ({usd(c.depositAmount, 2)}), financed ones too. The deal stays at its stage until a manager approves.</p></details>)}
          {c.invoices.length > 0 && <ul className="divide-y divide-slate-100 rounded-md border border-slate-200 text-sm">{c.invoices.map((i) => (
            <li key={i.id} className="flex flex-wrap items-center gap-2 px-3 py-2"><Link href={`/invoices/${i.id}`} className="text-violet-700 hover:underline">Invoice #{i.number}</Link>
              <span className="text-slate-600">{INVOICE_KINDS[i.kind] ?? i.kind}</span><span className="ml-auto font-medium">{usd(i.total, 2)}</span>
              <span className={`rounded px-2 py-0.5 text-xs ${STATUS_STYLE[i.status] ?? ""}`}>{INVOICE_STATUS[i.status] ?? i.status}</span></li>))}</ul>}
          {c.invoices.length > 0 && <ul className="text-sm text-slate-600">{c.invoices.flatMap((i) => i.payments.map((p) =>
            <li key={p.id}>{date(p.receivedAt)}: {usd(p.amount, 2)} by {p.method}{p.reference ? ` (${p.reference})` : ""} · invoice #{i.number}</li>))}</ul>}
        </section>
      )}

      <article className="bg-white rounded-xl border border-slate-200 p-5">
        <ContractBody c={c} choices={{ cashPct: await depositPercentFor("cash"), finPct: await depositPercentFor("financing") }} />
        {c.signature && (
          <div className="mt-5 border-t border-slate-200 pt-4 text-sm">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={c.signature} alt={`Signature of ${c.signerName}`} className="h-20 bg-white" />
            <p className="text-slate-600">Signed by {c.signerName} on {c.signedAt?.toLocaleString("en-US", { timeZone: "America/Phoenix" })}{c.signerIp ? ` from ${c.signerIp}` : ""}</p>
          </div>
        )}
      </article>

      {can(perms, "contracts", "delete") && c.status !== "void" && (
        <details className="rounded-xl border border-red-200 bg-white p-4 text-sm"><summary className="cursor-pointer font-medium text-red-700">Void this contract</summary>
          <form action={voidContractAction} className="mt-3 space-y-3"><input type="hidden" name="contractId" value={c.id} />
            <ul className="list-disc space-y-1 pl-5 text-slate-600">
              <li>The contract and its invoice are voided. Payments already recorded stay on record, so refund them outside RyzeOS if needed.</li>
              {c.opportunity?.job && <li>Project #{c.opportunity.job.number} moves to Cancelled and its install visit is cancelled.</li>}
              <li>The quote is archived and the deal goes back to Appointment Ran, so you can make a new quote and contract.</li>
            </ul>
            <div className="flex flex-wrap gap-2"><input name="reason" placeholder="Reason (e.g. customer cancelled, test)" className={`${input} min-w-64 flex-1`} />
              <button className={`${btn} bg-red-600 text-white`}>Void contract</button></div></form>
        </details>)}
    </div>
  );
}
