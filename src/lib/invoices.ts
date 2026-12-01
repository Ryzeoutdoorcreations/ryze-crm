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
function statusFor(inv: { status: string; total: number; paid: number; dueAt: Date | null }) {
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

export async function recordPayment(invoiceId: string, p: { amount: number; method: string; reference?: string | null; receivedAt: Date }, userId: string) {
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

export async function voidInvoice(invoiceId: string, reason: string, userId: string) {
  const inv = await db.invoice.findUniqueOrThrow({ where: { id: invoiceId }, include: { _count: { select: { payments: true } } } });
  if (inv._count.payments) throw new Error("This invoice has payments recorded, so it can't be voided.");
  await db.invoice.update({ where: { id: inv.id }, data: { status: "void", balance: 0 } });
  await db.activity.create({ data: { type: "invoice_void", body: `Invoice #${inv.number} voided${reason ? `: ${reason}` : ""}`, customerId: inv.customerId, jobId: inv.jobId, userId } });
  await audit(userId, "invoice", inv.id, "void", { reason });
}
