/**
 * Recording online card payments and refunds on a RyzeOS invoice, whichever processor took the money (the Patriot
 * Payments gateway since 2026-12-04, Stripe before that). Each processor claims its own payment first, so a payment is only ever counted once.
 */
import { db } from "./db";
import { recordPayment, statusFor } from "./invoices";
import { contractReadiness, recordDeposit } from "./contracts";
import { refundIssuedMessage } from "./customer-messages";

const r2 = (v: number) => Math.round(v * 100) / 100;

/**
 * Records a paid online payment on its invoice. `claim` must return false when this payment was already recorded.
 * Deposits on a contract go through the deposit step (which moves the deal along); anything else is a plain payment.
 */
export async function recordOnline(p: { invoiceId: string; amount: number; method: string; reference: string; receivedAt: Date;
  claim: () => Promise<boolean> }) {
  const inv = await db.invoice.findUnique({ where: { id: p.invoiceId }, select: { id: true, contractId: true } });
  if (!inv) return { skipped: "invoice not found" };
  if (!(await p.claim())) return { skipped: "already recorded" };
  const pay = { amount: r2(p.amount), method: p.method, reference: p.reference, receivedAt: p.receivedAt };
  try {
    if (inv.contractId && !(await contractReadiness(inv.contractId)).depositOk) await recordDeposit(inv.contractId, pay, null);
    else await recordPayment(inv.id, pay, null);
  } catch (e) {
    // e.g. paid twice in two tabs: the money is in, so flag it for the office instead of failing over and over.
    const full = await db.invoice.findUnique({ where: { id: inv.id }, select: { number: true, customerId: true, jobId: true } });
    if (full) await db.activity.create({ data: { type: "payment_problem", body: `Online payment of $${pay.amount.toFixed(2)} (${p.reference}) on invoice #${full.number} wasn't recorded: ${(e as Error).message} Check the card processor and refund or record it by hand.`, customerId: full.customerId, jobId: full.jobId } });
    return { problem: (e as Error).message }; // the claim stays, so the office isn't flagged again on every check
  }
  return { recorded: pay.amount };
}

/**
 * A refund done at the card processor. `refundedTotal` is everything refunded so far on the payment recorded with
 * reference `reference`; a negative "refund" payment is added for whatever part isn't on the invoice yet, so the invoice's
 * paid amount, balance and status (and reports) follow. Repeats only ever add the difference. If the original payment
 * isn't in RyzeOS (taken outside it, or deleted by hand), nothing is added.
 */
export async function recordRefund(reference: string, refundedTotal: number, via: string) {
  const original = await db.payment.findFirst({ where: { reference, amount: { gt: 0 } }, orderBy: { createdAt: "asc" } });
  if (!original || !(refundedTotal > 0)) return { skipped: "not a RyzeOS payment" };
  const ref = reference.replace(/^(\S+) /, "$1 refund ");
  const refunded = Math.min(r2(refundedTotal), Number(original.amount));
  const added = await db.$transaction(async (tx) => {
    // One at a time per payment, so two quick partial refunds can't both add the same difference.
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${ref}))`;
    const done = await tx.payment.aggregate({ where: { invoiceId: original.invoiceId, reference: ref }, _sum: { amount: true } });
    const amount = r2(refunded + Number(done._sum.amount ?? 0)); // done is negative
    if (!(amount > 0.004)) return null;
    const inv = await tx.invoice.findUniqueOrThrow({ where: { id: original.invoiceId } });
    const total = Number(inv.total), paid = r2(Number(inv.paid) - amount);
    const row = await tx.payment.create({ data: { invoiceId: inv.id, amount: -amount, method: original.method, reference: ref, receivedAt: new Date(), note: `Refunded in ${via}` } });
    await tx.invoice.update({ where: { id: inv.id }, data: { paid, balance: inv.status === "void" ? 0 : r2(total - paid),
      status: statusFor({ status: inv.status, total, paid, dueAt: inv.dueAt }) } });
    return { amount, inv, row };
  });
  if (!added) return { skipped: "already recorded" };
  const { amount, inv, row } = added;
  const whole = refunded >= Number(original.amount);
  await db.activity.create({ data: { type: "payment_refunded", body: `Refund of $${amount.toFixed(2)} issued in ${via} on invoice #${inv.number} (${whole ? "the whole" : `$${refunded.toFixed(2)} of the`} $${Number(original.amount).toFixed(2)} payment refunded so far). The invoice balance was updated${inv.contractId ? ". If the job is cancelled, void the invoice (and contract) too" : ""}.`, customerId: inv.customerId, jobId: inv.jobId } });
  // The customer's refund receipt (text + email, Settings > Customer messages). Never fails the refund.
  await refundIssuedMessage(row.id, null);
  await import("./sale-celebration").then((m) => m.refreshSaleCardForInvoice(inv.id)).catch(() => {});
  return { refunded: amount };
}
