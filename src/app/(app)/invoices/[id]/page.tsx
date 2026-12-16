import Link from "next/link";
import JobberHistory from "@/components/jobber-history";
import { notFound } from "next/navigation";
import { requireAccess } from "@/lib/auth";
import { can, canDeleteInvoice, canVoidInvoice } from "@/lib/permissions";
import { db } from "@/lib/db";
import { assertCustomer } from "@/lib/scope";
import { date, usd } from "@/lib/format";
import { INVOICE_KINDS, PAYMENT_METHODS, fromJobber, openInJobber } from "@/lib/invoices";
import { invoiceToken, loadInvoice } from "@/lib/invoice-view";
import { InvoiceDocument } from "@/components/invoice-document";
import { PrintButton } from "@/components/print-button";
import { CopyLink } from "@/components/copy-link";
import { billJobberRestAction, deleteInvoiceAction, deletePaymentAction, emailInvoiceAction, recordPaymentAction, chargeSavedCardAction, refundCardPaymentAction, removeSavedCardAction, restoreInvoiceAction, sendInvoiceAction, voidInvoiceAction } from "../actions";
import { emailReady } from "@/lib/email";
import { payableNow } from "@/lib/stripe";
import { onlinePayReady, onlineProvider } from "@/lib/online-pay";
import { PayAmountField } from "@/components/pay-amount-field";
import { patriotReady, cardsOnFile } from "@/lib/patriot";
import { explainDecline, rawDecline } from "@/lib/card-declines";

const input = "rounded-md border border-slate-300 px-2 py-1.5 text-sm block";
const btn = "rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-medium text-slate-700";

export default async function InvoicePage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ ok?: string; error?: string; collect?: string }> }) {
  const session = await requireAccess("financials");
  const { perms } = session;
  const { id } = await params;
  const sp = await searchParams;
  const inv = await loadInvoice({ id });
  if (!inv) notFound();
  await assertCustomer(session, inv.customerId);
  // Jobber invoices are history: collected and closed in Jobber, never owed, paid, charged or emailed from RyzeOS.
  const jobber = fromJobber(inv), jobberOpen = openInJobber(inv);
  const open = !jobber && inv.status !== "void" && Number(inv.balance) > 0;
  const today = new Date().toLocaleDateString("en-CA", { timeZone: "America/Phoenix" });
  const token = jobber || inv.status === "draft" || inv.status === "void" ? null : await invoiceToken(inv.id);
  const site = process.env.URL ?? "https://ryzecrm.netlify.app";
  const emailOn = (await emailReady());
  const mayVoid = canVoidInvoice(perms), mayDelete = canDeleteInvoice(session.user.role.key);
  const paidSoFar = Number(inv.paid);
  // Card payment online (Patriot gateway, or Stripe): the customer pays on our card page or the processor's page (on this device or their own) and it's recorded by itself.
  const online = token && open && (await onlinePayReady()) ? await payableNow(inv.id) : null;
  // The customer's card on file (saved with their last online card payment), and what it would be charged right now.
  // All of them: the customer's wallet in the card gateway plus any RyzeOS saved card not in it yet (Tricera rep, 2026-12-07).
  const wallet = open && (await patriotReady()) ? await cardsOnFile(inv.customerId) : null;
  const cards = wallet?.cards ?? [];
  const cardOwed = cards.length ? (online ?? await payableNow(inv.id)) : null;
  const exp = (c: { expMonth: number | null; expYear: number | null }) => c.expMonth && c.expYear ? `${String(c.expMonth).padStart(2, "0")}/${String(c.expYear).slice(-2)}` : "";
  // Card charges that didn't go through, with the processor's own code and reason (newest first).
  const declines = await db.cardDecline.findMany({ where: { invoiceId: inv.id }, orderBy: { createdAt: "desc" }, take: 10 });
  const lineItems = await db.invoiceLineItem.findMany({ where: { invoiceId: inv.id, total: { gt: 0 } }, orderBy: { order: "asc" }, select: { id: true, name: true, total: true } });
  const mayCharge = can(perms, "financials", "create");
  const provider = online ? await onlineProvider() : null;
  // Card payments taken through RyzeOS that can still be refunded to the card from here: payment id -> amount left.
  const refundable = new Map<string, number>();
  if (mayDelete && (await patriotReady())) for (const p of inv.payments) {
    const m = p.reference?.match(/^Patriot (\d+)$/);
    if (!m || !(Number(p.amount) > 0)) continue;
    const back = inv.payments.filter((q) => q.reference === `Patriot refund ${m[1]}`).reduce((t, q) => t + Number(q.amount), 0);
    const left = Math.round((Number(p.amount) + back) * 100) / 100;
    if (left > 0) refundable.set(p.id, left);
  }
  const [voidedBy, finalizedPay] = await Promise.all([
    inv.status === "void" && inv.voidedById ? db.user.findUnique({ where: { id: inv.voidedById }, select: { name: true } }) : null,
    (mayVoid || mayDelete) && inv.jobId ? db.payout.count({ where: { jobId: inv.jobId } }) : 0,
  ]);
  // What changes when this invoice stops counting, in plain words, shown before voiding or deleting.
  const effects = jobber ? ["This invoice came from Jobber, so it doesn't count in RyzeOS totals either way. If Jobber still has it, the next Sync changes sets it back to what Jobber shows: void or delete it in Jobber too."] : [
    paidSoFar > 0 && `The ${usd(paidSoFar, 2)} paid on it stops counting as collected (reports, the customer's balance${inv.contract ? ", the contract's deposit" : ""}). If money has to go back to the customer, refund card payments under Payments on this invoice first (before voiding); anything else is refunded outside RyzeOS (GoodLeap or a check).`,
    inv.contract && `This is the invoice for contract #${inv.contract.number}. A fresh invoice for the contract is made the next time a payment is recorded on it.`,
    inv.job && `Job #${inv.job.number} will show this much less invoiced, and the rep's commission waits until the job is fully invoiced and paid again.`,
    finalizedPay > 0 && "Commission or crew pay was already finalized for this job. That stays as it is; change it on the Payouts page if needed.",
  ].filter(Boolean) as string[];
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
        <PrintButton className={btn} appUrl={token ? `/i/${token}?print=1` : undefined} />
      </div>
      {sp.ok && <p className="rounded-md bg-green-50 border border-green-200 px-4 py-2 text-sm text-green-900 print:hidden">{sp.ok}</p>}
      {sp.error && <p className="rounded-md bg-red-50 border border-red-200 px-4 py-2 text-sm text-red-800 print:hidden">{sp.error}</p>}

      {inv.status === "void" && (
        <div className="flex flex-wrap items-center gap-3 rounded-xl border border-slate-300 bg-slate-100 px-4 py-3 text-sm text-slate-700 print:hidden">
          <p className="min-w-0 grow"><b>Voided</b>{inv.voidedAt && ` ${date(inv.voidedAt)}`}{voidedBy && ` by ${voidedBy.name}`}{inv.voidReason && <>: {inv.voidReason}</>}
            {paidSoFar > 0 && <span className="block text-slate-500">The {usd(paidSoFar, 2)} in payments below is kept for the record but doesn&apos;t count anywhere.</span>}</p>
          {mayVoid && <form action={restoreInvoiceAction}><input type="hidden" name="invoiceId" value={inv.id} />
            <button className={btn}>Undo void</button></form>}
        </div>
      )}
      {jobber && (
        <div className="space-y-2 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-950 print:hidden">
          <p><b>From Jobber: history only.</b> {jobberOpen
            ? <>Jobber shows {usd(inv.balance, 2)} still open. Collect and close it in Jobber. RyzeOS doesn&apos;t count it as owed anywhere (unpaid totals, the customer&apos;s balance, reports, the customer portal), and it can&apos;t be paid or charged here.</>
            : <>It doesn&apos;t count in RyzeOS totals or reports, and it can&apos;t be paid or charged here.</>}</p>
          {jobberOpen && <p className="text-amber-900">Its final status comes over when you run <b>Sync changes</b> in <Link href="/settings/jobber" className="underline">Settings &gt; Jobber migration</Link> (do one last sync before you leave Jobber).</p>}
          {jobberOpen && can(perms, "financials", "create") && (
            <details className="confirm-pop">
              <summary className="inline-block cursor-pointer rounded-lg border border-amber-300 bg-white px-3 py-2 font-medium text-amber-900">Bill the rest in RyzeOS</summary>
              <div className="confirm-pop-panel space-y-3 rounded-2xl bg-white p-5 shadow-xl">
                <p className="font-semibold text-slate-900">Bill {usd(inv.balance, 2)} with a new RyzeOS invoice?</p>
                <p className="text-sm text-slate-600">Only for money still owed after you&apos;ve stopped using Jobber. RyzeOS makes a new draft invoice for {inv.customer.displayName}{inv.job ? ` on job #${inv.job.number}` : ""} and collects it like any other. This Jobber invoice stays as history. Don&apos;t also collect it in Jobber.</p>
                <form action={billJobberRestAction}><input type="hidden" name="invoiceId" value={inv.id} />
                  <button className="w-full rounded-xl bg-violet-700 px-5 py-3 text-sm font-semibold text-white">Make the RyzeOS invoice</button></form>
              </div>
            </details>
          )}
        </div>
      )}
      <InvoiceDocument inv={inv} internal />
      <JobberHistory invoiceId={inv.id} />
      {inv.financed && open && <p className="text-xs text-slate-500 print:hidden">When GoodLeap pays, record it below with the method GoodLeap. It isn&apos;t counted as paid before then.</p>}

      {!jobber && inv.status !== "void" && can(perms, "financials", "edit") && (emailOn || inv.status === "draft") && (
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

      {!jobber && <section id="pay" className="scroll-mt-20 bg-white rounded-xl border border-slate-200 p-5 space-y-3 print:hidden">
        <h2 className="font-semibold text-slate-900">Record a payment</h2>
        {sp.collect && open && <p className="rounded-md border border-green-200 bg-green-50 px-3 py-2 text-sm text-green-900">Invoice #{inv.number} is ready. {online && online.amount > 0 ? "Take the card below" : "Record the payment below"}{cards.length ? ", charge a card on file" : ""}{online && online.amount > 0 ? ", or record a check or cash" : ""}.{emailOn && inv.customer.email ? " To have them pay later, email it from the button above: the email has a Pay button." : ""}</p>}
        {!open && <p className="text-sm text-slate-500">Nothing is owed on this invoice.</p>}
        {online && online.amount > 0 && (
          <form action="/api/public/pay" method="post" className="space-y-1 rounded-lg border border-violet-200 bg-violet-50 p-3">
            <input type="hidden" name="invoice" value={token!} />
            {mayCharge && provider === "patriot"
              ? <PayAmountField standard={online.amount} max={Math.max(Number(inv.balance), 0)} label={online.label} deposit={online.label === "Deposit"}
                  buttonText="Take card payment online: {amount}" buttonClass="w-full rounded-lg bg-violet-700 px-4 py-3 text-base font-semibold text-white disabled:opacity-50 sm:w-auto" />
              : <button className="w-full rounded-lg bg-violet-700 px-4 py-3 text-base font-semibold text-white sm:w-auto">Take card payment online: {usd(online.amount, 2)}</button>}
            <p className="text-xs text-slate-600">Opens the secure card payment page for the {online.label.toLowerCase()} on this device. Hand it to the customer, or send them the invoice link (Copy link above): it has the same Pay button. The payment is recorded here by itself.</p>
          </form>
        )}
        {cards.length > 0 && (
          <div className="space-y-2 rounded-lg border border-green-200 bg-green-50 p-3">
            <p className="text-sm font-semibold text-slate-800">Cards on file</p>
            {wallet && !wallet.walletOk && <p className="text-xs text-amber-800">The card gateway didn&apos;t answer, so this shows RyzeOS&apos;s own list. Refresh in a minute to see the customer&apos;s full wallet.</p>}
            <ul className="space-y-2">{cards.map((card) => (
              <li key={card.key} className="space-y-2 rounded-lg bg-white/70 p-2.5">
                <p className="text-sm text-slate-800">
                  <span className="font-medium">{card.brand ?? "Card"} ending {card.last4 ?? "????"}</span>{exp(card) && `, expires ${exp(card)}`}
                  {card.isDefault && <span className="ml-2 rounded bg-green-100 px-1.5 py-0.5 text-xs text-green-800">Default</span>}
                  <span className="block text-xs text-slate-500">
                    {card.savedBy ? `Saved${card.savedAt ? ` ${date(card.savedAt)}` : ""} when ${card.savedBy} paid online.` : `Added in the card gateway${card.savedAt ? ` ${date(card.savedAt)}` : ""}.`}
                    {card.inWallet ? " In the customer's wallet in the card gateway." : " Not in the gateway wallet yet (it's added by itself within a few minutes)."}
                  </span>
                </p>
                {mayCharge && (
                  <div className="flex flex-wrap items-center gap-2">
                    {cardOwed && cardOwed.amount > 0 ? (
                      <details className="confirm-pop">
                        <summary className="cursor-pointer rounded-lg bg-green-700 px-4 py-2.5 text-sm font-semibold text-white">Charge card</summary>
                        <div className="confirm-pop-panel space-y-3 rounded-2xl bg-white p-5 shadow-xl">
                          <p className="font-semibold text-slate-900">Charge {card.brand ?? "the card"} ending {card.last4 ?? "????"}?</p>
                          <p className="text-sm text-slate-600">This is the {cardOwed.label.toLowerCase()} on invoice #{inv.number}.{card.notice ? <> When they saved the card the customer was told: &ldquo;{card.notice}&rdquo;</> : " Only charge it if the customer agreed to this payment."}</p>
                          <form action={chargeSavedCardAction}>
                            <input type="hidden" name="invoiceId" value={inv.id} /><input type="hidden" name="cardKey" value={card.key} />
                            <PayAmountField standard={cardOwed.amount} max={Math.max(Number(inv.balance), 0)} label={cardOwed.label} deposit={cardOwed.label === "Deposit"}
                              buttonText={`Charge {amount} to ${card.brand ?? "card"} ${card.last4 ?? ""}`.trim()} buttonClass="w-full rounded-xl bg-green-700 px-5 py-3 text-sm font-semibold text-white disabled:opacity-50" />
                          </form>
                        </div>
                      </details>
                    ) : <p className="text-xs text-slate-600">Nothing to charge right now{inv.financed ? " (financed job)" : ""}.</p>}
                    <details className="confirm-pop">
                      <summary className="cursor-pointer rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-700">Remove card</summary>
                      <div className="confirm-pop-panel space-y-3 rounded-2xl bg-white p-5 shadow-xl">
                        <p className="font-semibold text-slate-900">Remove {card.brand ?? "the card"} ending {card.last4 ?? "????"}?</p>
                        <p className="text-sm text-slate-600">It comes out of RyzeOS and the customer&apos;s wallet in the card gateway, and won&apos;t be charged again. Use this when the customer asks, or the card has expired or was declined as lost or stolen.</p>
                        <form action={removeSavedCardAction}>
                          <input type="hidden" name="invoiceId" value={inv.id} /><input type="hidden" name="cardKey" value={card.key} />
                          <button className="w-full rounded-xl bg-red-600 px-5 py-3 text-sm font-semibold text-white">Remove card</button>
                        </form>
                      </div>
                    </details>
                  </div>
                )}
              </li>))}</ul>
          </div>
        )}
        {open && can(perms, "financials", "create") && (
          <form action={recordPaymentAction} className="flex flex-wrap items-end gap-2">
            <input type="hidden" name="invoiceId" value={inv.id} />
            <label className="text-xs text-slate-600">Amount<input name="amount" inputMode="decimal" defaultValue={Number(inv.balance).toFixed(2)} required className={`${input} w-28`} /></label>
            <label className="text-xs text-slate-600">Method<select name="method" defaultValue={inv.financed ? "goodleap" : "check"} className={input}>{PAYMENT_METHODS.map((m) => <option key={m} value={m}>{m === "goodleap" ? "GoodLeap" : m === "ach" ? "ACH" : m[0].toUpperCase() + m.slice(1)}</option>)}</select></label>
            <label className="text-xs text-slate-600">Received<input type="date" name="receivedAt" defaultValue={today} className={input} /></label>
            <label className="text-xs text-slate-600 grow">Reference<input name="reference" placeholder="Check #, transaction ID…" className={`${input} w-full`} /></label>
            <button className="rounded-md bg-green-700 px-3 py-1.5 text-sm font-medium text-white">Record payment</button>
          </form>
        )}
      </section>}

      {declines.length > 0 && (
        <section className="space-y-2 rounded-xl border border-red-200 bg-white p-4 sm:p-5 print:hidden">
          <h2 className="font-semibold text-slate-900">Card payments that didn&apos;t go through</h2>
          <p className="text-sm text-slate-500">What the card processor said, word for word, and what to do about it. Tap one for details.</p>
          <ul className="divide-y divide-slate-100">{declines.map((d) => {
            const help = explainDecline(d);
            return (
              <li key={d.id} className="py-2">
                <details>
                  <summary className="flex cursor-pointer list-none flex-wrap items-center gap-x-3 gap-y-1 text-sm">
                    {d.serious && <span className="rounded bg-red-600 px-1.5 py-0.5 text-xs font-semibold text-white">Alert</span>}
                    <span className="min-w-0 grow"><span className="font-medium text-slate-900">{help.title}</span> <span className="text-slate-500">· {date(d.createdAt)} · {d.who}</span></span>
                    <span className="tabular-nums font-medium">{usd(d.amount, 2)}</span>
                    <span className="rounded-md border border-slate-300 px-2 py-0.5 text-xs text-slate-600">What to do</span>
                  </summary>
                  <div className={`mt-2 space-y-1.5 rounded-lg p-3 text-sm ${d.serious ? "bg-red-50 text-red-950" : "bg-slate-50 text-slate-800"}`}>
                    <p><span className="font-medium">Processor said:</span> <span className="font-mono text-xs">{rawDecline(d)}</span>{d.status ? <span className="text-xs text-slate-500"> ({d.status}{d.statusCode ? ` ${d.statusCode}` : ""})</span> : null}</p>
                    {(d.avs || d.cvv) && <p className="text-xs text-slate-600">{d.avs ? `ZIP/address check: ${d.avs}` : ""}{d.avs && d.cvv ? " · " : ""}{d.cvv ? `CVV check: ${d.cvv}` : ""}</p>}
                    <p><span className="font-medium">What it means:</span> {help.meaning}</p>
                    <p><span className="font-medium">What to do:</span> {help.todo}</p>
                  </div>
                </details>
              </li>);
          })}</ul>
        </section>
      )}

      {mayDelete && inv.payments.length > 0 && (
        <section className="space-y-2 rounded-xl border border-slate-200 bg-white p-4 sm:p-5 print:hidden">
          <h2 className="font-semibold text-slate-900">Payments on this invoice</h2>
          <p className="text-sm text-slate-500">Refund a card payment back to the customer&apos;s card, or delete a payment that was entered by mistake or didn&apos;t go through (like a bounced check). The balance is worked out again{inv.contract ? ", and the contract's deposit with it" : ""}. A copy is kept in the history.</p>
          <ul className="divide-y divide-slate-100">{inv.payments.map((p) => (
            <li key={p.id} className="py-2">
              <details>
                <summary className="flex cursor-pointer list-none flex-wrap items-center gap-x-3 gap-y-1 text-sm">
                  <span className="min-w-0 grow">{date(p.receivedAt)} · {Number(p.amount) < 0 ? "Refund · " : ""}{p.method === "goodleap" || p.method === "financing" ? "GoodLeap" : p.method === "ach" ? "ACH" : p.method[0].toUpperCase() + p.method.slice(1)}{p.reference ? ` · ${p.reference}` : ""}</span>
                  <span className="tabular-nums font-medium">{usd(p.amount, 2)}</span>
                  {refundable.has(p.id) && <span className="rounded-md border border-violet-300 px-2.5 py-1 text-xs font-medium text-violet-700">Refund</span>}
                  <span className="rounded-md border border-red-300 px-2.5 py-1 text-xs font-medium text-red-700">Delete</span>
                </summary>
                {refundable.has(p.id) && (
                  <form action={refundCardPaymentAction} className="mt-2 space-y-2 rounded-lg bg-violet-50 p-3">
                    <input type="hidden" name="invoiceId" value={inv.id} /><input type="hidden" name="paymentId" value={p.id} />
                    <p className="text-sm font-medium text-violet-950">Refund to the customer&apos;s card</p>
                    <p className="text-xs text-violet-900">The money goes back to the card it came from{refundable.get(p.id)! < Number(p.amount) ? ` (${usd(refundable.get(p.id)!, 2)} of this payment is left to refund)` : ""}. Same day it&apos;s a void and the charge disappears; after that it&apos;s a refund that takes 5 to 10 days to reach the customer. The invoice balance is updated right away. This can&apos;t be undone.</p>
                    <div className="flex flex-wrap gap-x-4 gap-y-2 text-sm text-violet-950">
                      <label className="flex items-center gap-2"><input type="radio" name="how" value="full" defaultChecked className="h-4 w-4 accent-violet-700" /> All {usd(refundable.get(p.id)!, 2)}</label>
                      <label className="flex items-center gap-2"><input type="radio" name="how" value="part" className="h-4 w-4 accent-violet-700" /> Part of it: $
                        <input name="amount" inputMode="decimal" placeholder="0.00" className="w-28 rounded-md border border-violet-300 bg-white px-2 py-1.5 text-base sm:text-sm" /></label>
                    </div>
                    {lineItems.length > 0 && (
                      <label className="block text-xs text-violet-900">Part of it for one item? (optional)
                        <select name="itemId" defaultValue="" className="mt-1 block w-full rounded-md border border-violet-300 bg-white px-3 py-2 text-base sm:text-sm">
                          <option value="">No, an open amount</option>
                          {lineItems.map((li) => <option key={li.id} value={li.id}>{li.name} ({usd(li.total, 2)})</option>)}
                        </select>
                        <span className="mt-1 block text-violet-800">Pick &ldquo;Part of it&rdquo; above. Leave the amount empty to refund the item&apos;s full price, or type a smaller amount.</span>
                      </label>
                    )}
                    <label className="block text-xs text-violet-900">Reason (required)
                      <input name="reason" required maxLength={300} placeholder="Customer cancelled, overcharged…" className="mt-1 block w-full rounded-md border border-violet-300 bg-white px-3 py-2 text-base sm:text-sm" /></label>
                    <button className="w-full rounded-lg bg-violet-700 px-4 py-2.5 text-sm font-medium text-white sm:w-auto">Refund to card</button>
                  </form>
                )}
                <form action={deletePaymentAction} className="mt-2 space-y-2 rounded-lg bg-red-50 p-3">
                  <input type="hidden" name="invoiceId" value={inv.id} /><input type="hidden" name="paymentId" value={p.id} />
                  {refundable.has(p.id) && <p className="text-xs text-red-900">Deleting doesn&apos;t give the customer their money back. To send it back to their card, use Refund above.</p>}
                  <label className="block text-xs text-red-900">Why are you deleting this {usd(p.amount, 2)} payment? (required)
                    <input name="reason" required maxLength={500} placeholder="Entered twice, check bounced…" className="mt-1 block w-full rounded-md border border-red-300 bg-white px-3 py-2 text-base sm:text-sm" /></label>
                  <button className="w-full rounded-lg bg-red-800 px-4 py-2.5 text-sm font-medium text-white sm:w-auto">Delete this payment</button>
                </form>
              </details>
            </li>))}</ul>
        </section>
      )}
      {((mayVoid && inv.status !== "void") || mayDelete) && (
        <section id="void-delete" className="scroll-mt-20 space-y-3 rounded-xl border border-red-200 bg-white p-4 sm:p-5 print:hidden">
          <h2 className="font-semibold text-slate-900">Void or delete</h2>
          {inv.status !== "void" && effects.length > 0 && <ul className="list-disc space-y-1 pl-5 text-sm text-slate-600">{effects.map((e) => <li key={e}>{e}</li>)}</ul>}
          {mayVoid && inv.status !== "void" && (
            <details className="rounded-lg border border-slate-200 p-3">
              <summary className="cursor-pointer text-sm font-medium text-red-700">Void this invoice</summary>
              <form action={voidInvoiceAction} className="mt-3 space-y-2">
                <input type="hidden" name="invoiceId" value={inv.id} />
                <p className="text-sm text-slate-600">The invoice{inv.payments.length ? " and its payments" : ""} stay on record, marked void, and you can undo it later.</p>
                <label className="block text-xs text-slate-600">Reason (required)
                  <textarea name="reason" required rows={2} maxLength={500} placeholder="Duplicate invoice, customer cancelled, payment refunded…" className="mt-1 block w-full rounded-md border border-slate-300 px-3 py-2 text-base sm:text-sm" /></label>
                <button className="w-full rounded-lg bg-red-700 px-4 py-2.5 text-sm font-medium text-white sm:w-auto">Void invoice #{inv.number}</button>
              </form>
            </details>
          )}
          {mayDelete && (
            <details className="rounded-lg border border-red-200 bg-red-50 p-3">
              <summary className="cursor-pointer text-sm font-medium text-red-800">Delete this invoice for good</summary>
              <form action={deleteInvoiceAction} className="mt-3 space-y-2">
                <input type="hidden" name="invoiceId" value={inv.id} />
                <p className="text-sm text-red-900">This removes invoice #{inv.number}{inv.payments.length ? ` and its ${inv.payments.length} payment${inv.payments.length === 1 ? "" : "s"}` : ""} from RyzeOS. It can&apos;t be undone. A copy is kept in the history (audit log). Only owners and admins can do this; voiding is usually the better choice.</p>
                <label className="block text-xs text-red-900">Reason (required)
                  <textarea name="reason" required rows={2} maxLength={500} className="mt-1 block w-full rounded-md border border-red-300 bg-white px-3 py-2 text-base sm:text-sm" /></label>
                <label className="block text-xs text-red-900">Type <b>{inv.number}</b> to confirm
                  <input name="confirm" required inputMode="numeric" autoComplete="off" className="mt-1 block w-40 rounded-md border border-red-300 bg-white px-3 py-2 text-base sm:text-sm" /></label>
                <button className="w-full rounded-lg bg-red-800 px-4 py-2.5 text-sm font-medium text-white sm:w-auto">Delete invoice #{inv.number}</button>
              </form>
            </details>
          )}
        </section>
      )}
    </div>
  );
}
