/** Invoices beyond the contract deposit: create, send, record payments, void. Amounts are whole invoices (no line items yet). */
import { db } from "./db";
import { paymentReceivedMessage } from "./customer-messages";
import { audit } from "./audit";
import { withNumber } from "./contracts";

const r2 = (v: number) => Math.round(v * 100) / 100;
export const INVOICE_STATUS: Record<string, string> = { draft: "Draft", sent: "Sent", partial: "Partly paid", past_due: "Past due", paid: "Paid", void: "Void" };
export const INVOICE_KINDS: Record<string, string> = { deposit: "Deposit", progress: "Progress", final: "Final", project: "Project", standard: "Invoice" };
/** Badge colours for each status. */
export const STATUS_STYLE: Record<string, string> = {
  draft: "bg-slate-100 text-slate-700", sent: "bg-sky-100 text-sky-800", partial: "bg-amber-100 text-amber-800",
  past_due: "bg-red-100 text-red-800", paid: "bg-green-100 text-green-800", void: "bg-slate-200 text-slate-500 line-through",
};
export const PAYMENT_METHODS = ["goodleap", "card", "ach", "check", "cash", "financing"] as const;

/** Status from the money: paid in full, partly paid, past due, or as it was. */
export function statusFor(inv: { status: string; total: number; paid: number; dueAt: Date | null }) {
  if (inv.status === "void") return "void";
  if (inv.paid >= inv.total && inv.total > 0) return "paid";
  if (inv.dueAt && inv.dueAt < new Date() && inv.status !== "draft") return "past_due";
  if (inv.paid > 0) return "partial";
  return inv.status === "paid" || inv.status === "partial" || inv.status === "past_due" ? "sent" : inv.status;
}

/** What is left to bill on a job: contract value minus everything already invoiced (not void). */
export async function jobBalanceToBill(jobId: string) {
  const job = await db.job.findUniqueOrThrow({ where: { id: jobId }, select: { contractValue: true, invoices: { where: { status: { not: "void" } }, select: { total: true } } } });
  return r2(Number(job.contractValue) - job.invoices.reduce((s, i) => s + Number(i.total), 0));
}

export async function createInvoice(p: { customerId: string; jobId?: string | null; kind: string; subject: string; amount: number; dueAt?: Date | null }, userId: string) {
  if (!(p.amount > 0)) throw new Error("Enter the invoice amount.");
  const job = p.jobId ? await db.job.findUniqueOrThrow({ where: { id: p.jobId }, select: { id: true, customerId: true, number: true } }) : null;
  const customerId = job?.customerId ?? p.customerId;
  const inv = await withNumber("invoice", (number) => db.invoice.create({ data: {
    number, subject: p.subject || (job ? `Job #${job.number}` : "Invoice"), status: "draft", kind: INVOICE_KINDS[p.kind] ? p.kind : "standard",
    customerId, jobId: job?.id ?? null, total: r2(p.amount), paid: 0, balance: r2(p.amount), issuedAt: new Date(), dueAt: p.dueAt ?? null } }));
  await db.activity.create({ data: { type: "invoice_created", body: `Invoice #${inv.number} created for $${p.amount.toFixed(2)}`, customerId, jobId: job?.id ?? null, userId } });
  await audit(userId, "invoice", inv.id, "create", { amount: p.amount, jobId: job?.id ?? null });
  return inv;
}

export async function markInvoiceSent(invoiceId: string, userId: string) {
  const inv = await db.invoice.findUniqueOrThrow({ where: { id: invoiceId } });
  if (inv.status !== "draft") return inv;
  const updated = await db.invoice.update({ where: { id: inv.id }, data: { status: statusFor({ ...inv, status: "sent", total: Number(inv.total), paid: Number(inv.paid) }), issuedAt: new Date() } });
  await db.activity.create({ data: { type: "invoice_sent", body: `Invoice #${inv.number} marked as sent`, customerId: inv.customerId, jobId: inv.jobId, userId } });
  await audit(userId, "invoice", inv.id, "sent");
  return updated;
}

export async function recordPayment(invoiceId: string, p: { amount: number; method: string; reference?: string | null; receivedAt: Date }, userId: string | null) {
  const inv = await db.invoice.findUniqueOrThrow({ where: { id: invoiceId } });
  if (inv.status === "void") throw new Error("This invoice was voided.");
  if (!(p.amount > 0)) throw new Error("Enter the payment amount.");
  const paid = r2(Number(inv.paid) + p.amount), total = Number(inv.total);
  if (paid > total + 0.005) throw new Error(`That's more than the $${(total - Number(inv.paid)).toFixed(2)} still owed.`);
  const [payment] = await db.$transaction([
    db.payment.create({ data: { invoiceId, amount: p.amount, method: p.method, reference: p.reference || null, receivedAt: p.receivedAt } }),
    db.invoice.update({ where: { id: invoiceId }, data: { paid, balance: r2(total - paid), status: statusFor({ status: inv.status === "draft" ? "sent" : inv.status, total, paid, dueAt: inv.dueAt }) } }),
  ]);
  await db.activity.create({ data: { type: "payment", body: `Payment of $${p.amount.toFixed(2)} (${p.method}) on invoice #${inv.number}`, customerId: inv.customerId, jobId: inv.jobId, userId } });
  await audit(userId, "invoice", inv.id, "payment", { amount: p.amount, method: p.method });
  await paymentReceivedMessage(payment.id, userId);
}

/**
 * Voids an invoice, even one that's been paid (David, 2026-12-02). Nothing is erased: the invoice and its payments stay
 * on record, marked void with the reason, but a void invoice no longer counts anywhere (collected, balances, deposits,
 * commissions). Any money that has to go back to the customer is refunded outside RyzeOS.
 */
export async function voidInvoice(invoiceId: string, reason: string, userId: string) {
  const inv = await db.invoice.findUniqueOrThrow({ where: { id: invoiceId } });
  if (inv.status === "void") return;
  const why = reason.trim().slice(0, 500);
  if (!why) throw new Error("Say why you're voiding it. It's kept on the invoice and in the history.");
  await db.invoice.update({ where: { id: inv.id }, data: { status: "void", balance: 0, voidedAt: new Date(), voidedById: userId, voidReason: why } });
  const paid = Number(inv.paid);
  await db.activity.create({ data: { type: "invoice_void", body: `Invoice #${inv.number} voided: ${why}${paid > 0 ? ` ($${paid.toFixed(2)} in payments on it no longer counts)` : ""}`, customerId: inv.customerId, jobId: inv.jobId, userId } });
  await audit(userId, "invoice", inv.id, "void", { reason: why, wasStatus: inv.status, total: Number(inv.total), paid });
}

/** Undoes a void: the invoice and its payments count again. */
export async function restoreInvoice(invoiceId: string, userId: string) {
  const inv = await db.invoice.findUniqueOrThrow({ where: { id: invoiceId }, include: { contract: { select: { number: true, status: true } } } });
  if (inv.status !== "void") return;
  if (inv.contract?.status === "void") throw new Error(`Contract #${inv.contract.number} was voided, so its invoice stays void.`);
  if (inv.contractId) {
    const other = await db.invoice.findFirst({ where: { contractId: inv.contractId, status: { not: "void" }, id: { not: inv.id } }, select: { number: true } });
    if (other) throw new Error(`Invoice #${other.number} has replaced this one for contract #${inv.contract!.number}. Void that one first if you want this one back.`);
  }
  const total = Number(inv.total), paid = Number(inv.paid);
  const status = statusFor({ status: inv.issuedAt ? "sent" : "draft", total, paid, dueAt: inv.dueAt });
  await db.invoice.update({ where: { id: inv.id }, data: { status, balance: r2(total - paid), voidedAt: null, voidedById: null, voidReason: null } });
  await db.activity.create({ data: { type: "invoice_restored", body: `Invoice #${inv.number} is no longer void`, customerId: inv.customerId, jobId: inv.jobId, userId } });
  await audit(userId, "invoice", inv.id, "restore", { voidReason: inv.voidReason });
}

/**
 * Removes an invoice for good, with every payment on it (Owner and Admin only). A full copy goes to the audit log first, so
 * there is still a record of what was removed and why. Voiding is usually better: it keeps the invoice on screen.
 */
export async function deleteInvoice(invoiceId: string, reason: string, userId: string) {
  const inv = await db.invoice.findUniqueOrThrow({ where: { id: invoiceId }, include: { payments: true } });
  const why = reason.trim().slice(0, 500);
  if (!why) throw new Error("Say why you're deleting it. It's kept in the history.");
  await audit(userId, "invoice", inv.id, "delete", { reason: why, number: inv.number, subject: inv.subject, status: inv.status, kind: inv.kind,
    customerId: inv.customerId, jobId: inv.jobId, contractId: inv.contractId, total: Number(inv.total), paid: Number(inv.paid),
    payments: inv.payments.map((p) => ({ amount: Number(p.amount), method: p.method, reference: p.reference, receivedAt: p.receivedAt })) });
  await db.$transaction([
    db.payment.deleteMany({ where: { invoiceId: inv.id } }),
    db.invoice.delete({ where: { id: inv.id } }),
  ]);
  const paid = Number(inv.paid);
  await db.activity.create({ data: { type: "invoice_deleted", body: `Invoice #${inv.number} ($${Number(inv.total).toFixed(2)}${paid > 0 ? `, $${paid.toFixed(2)} paid` : ""}) was deleted: ${why}`, customerId: inv.customerId, jobId: inv.jobId, userId } });
}

/**
 * Removes one payment for good (Owner and Admin, David 2026-12-02): entered by mistake, wrong amount, bounced check.
 * The invoice's paid amount, balance and status are worked out again, and a copy of the payment goes to the audit log.
 */
export async function deletePayment(paymentId: string, reason: string, userId: string) {
  const p = await db.payment.findUniqueOrThrow({ where: { id: paymentId }, include: { invoice: true } });
  const why = reason.trim().slice(0, 500);
  if (!why) throw new Error("Say why you're deleting this payment. It's kept in the history.");
  const inv = p.invoice, amount = Number(p.amount), total = Number(inv.total);
  const paid = r2(Math.max(0, Number(inv.paid) - amount));
  await audit(userId, "invoice", inv.id, "payment_deleted", { reason: why, amount, method: p.method, reference: p.reference, receivedAt: p.receivedAt });
  await db.$transaction([
    db.payment.delete({ where: { id: p.id } }),
    db.invoice.update({ where: { id: inv.id }, data: { paid, balance: inv.status === "void" ? 0 : r2(total - paid),
      status: statusFor({ status: inv.status, total, paid, dueAt: inv.dueAt }) } }),
  ]);
  await db.activity.create({ data: { type: "payment_deleted", body: `Payment of $${amount.toFixed(2)} (${p.method}) removed from invoice #${inv.number}: ${why}`, customerId: inv.customerId, jobId: inv.jobId, userId } });
  return inv.id;
}
