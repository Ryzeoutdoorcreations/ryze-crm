"use server";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { requireAccess } from "@/lib/auth";
import { assertCustomer, ownInvoice, ownJob } from "@/lib/scope";
import { createInvoice, deleteInvoice, deletePayment, markInvoiceSent, recordPayment, restoreInvoice, voidInvoice } from "@/lib/invoices";
import { canDeleteInvoice, canVoidInvoice } from "@/lib/permissions";
import { db } from "@/lib/db";
import { invoiceToken } from "@/lib/invoice-view";
import { emailCustomer, siteUrl } from "@/lib/email";
import { usd } from "@/lib/format";

const str = (f: FormData, k: string) => String(f.get(k) ?? "").trim();
const money = (f: FormData, k: string) => Number(str(f, k).replace(/[$,\s]/g, ""));
const refresh = (id?: string) => { revalidatePath("/invoices"); if (id) revalidatePath(`/invoices/${id}`); revalidatePath("/jobs", "layout"); revalidatePath("/customers", "layout"); };
const fail = (path: string, e: unknown) => redirect(`${path}${path.includes("?") ? "&" : "?"}error=${encodeURIComponent((e as Error).message)}`);

export async function createInvoiceAction(f: FormData) {
  const session = await requireAccess("financials", "create");
  const jobId = str(f, "jobId") || null, customerId = str(f, "customerId");
  const back = str(f, "back") || "/invoices";
  if (jobId) await ownJob(session, jobId); else await assertCustomer(session, customerId);
  const due = str(f, "dueAt");
  let id: string;
  try {
    id = (await createInvoice({ customerId, jobId, kind: str(f, "kind"), subject: str(f, "subject"), amount: money(f, "amount"),
      dueAt: due ? new Date(`${due}T23:59:00-07:00`) : null }, session.user.id)).id;
  } catch (e) { fail(back, e); }
  refresh();
  redirect(`/invoices/${id!}`);
}

export async function sendInvoiceAction(f: FormData) {
  const session = await requireAccess("financials", "edit");
  const id = str(f, "invoiceId");
  await ownInvoice(session, id);
  await markInvoiceSent(id, session.user.id);
  refresh(id);
}

/** Emails the customer their invoice link (and marks a draft as sent). */
export async function emailInvoiceAction(f: FormData) {
  const session = await requireAccess("financials", "edit");
  const id = str(f, "invoiceId");
  await ownInvoice(session, id);
  const inv = await markInvoiceSent(id, session.user.id);
  if (inv.status === "void") return fail(`/invoices/${id}`, new Error("This invoice was voided."));
  const token = await invoiceToken(id);
  const balance = Number(inv.balance);
  const r = await emailCustomer({ customerId: inv.customerId, userId: session.user.id, jobId: inv.jobId,
    subject: `Invoice #${inv.number} from Ryze Outdoor Creations`,
    paragraphs: [balance > 0 ? `Here is invoice #${inv.number}. The balance due is ${usd(balance, 2)}.` : `Here is invoice #${inv.number} for your records. It's paid in full. Thank you!`,
      "You can view or print it from the link below."],
    button: { label: "View invoice", url: `${siteUrl()}/i/${token}` }, log: `invoice #${inv.number}` });
  refresh(id);
  redirect(`/invoices/${id}?${r.sent ? `ok=${encodeURIComponent(`Emailed to ${r.to}.`)}` : `error=${encodeURIComponent(r.reason)}`}`);
}

export async function recordPaymentAction(f: FormData) {
  const session = await requireAccess("financials", "create");
  const id = str(f, "invoiceId");
  await ownInvoice(session, id);
  const when = str(f, "receivedAt");
  try {
    await recordPayment(id, { amount: money(f, "amount"), method: str(f, "method") || "card", reference: str(f, "reference"),
      receivedAt: when ? new Date(`${when}T12:00:00-07:00`) : new Date() }, session.user.id);
  } catch (e) { fail(`/invoices/${id}`, e); }
  refresh(id);
  redirect(`/invoices/${id}?ok=${encodeURIComponent("Payment recorded.")}`);
}

export async function voidInvoiceAction(f: FormData) {
  const session = await requireAccess("financials");
  const id = str(f, "invoiceId");
  if (!canVoidInvoice(session.perms)) fail(`/invoices/${id}`, new Error("Your role can't void invoices. Ask an owner or admin."));
  await ownInvoice(session, id);
  try { await voidInvoice(id, str(f, "reason"), session.user.id); } catch (e) { fail(`/invoices/${id}`, e); }
  refresh(id);
  redirect(`/invoices/${id}?ok=${encodeURIComponent("Invoice voided. It no longer counts anywhere. You can undo it from this page.")}`);
}

export async function restoreInvoiceAction(f: FormData) {
  const session = await requireAccess("financials");
  const id = str(f, "invoiceId");
  if (!canVoidInvoice(session.perms)) fail(`/invoices/${id}`, new Error("Your role can't change voided invoices."));
  await ownInvoice(session, id);
  try { await restoreInvoice(id, session.user.id); } catch (e) { fail(`/invoices/${id}`, e); }
  refresh(id);
  redirect(`/invoices/${id}?ok=${encodeURIComponent("The void was undone. The invoice and its payments count again.")}`);
}

/** Owner and Admin only. The person types the invoice number to confirm. */
export async function deleteInvoiceAction(f: FormData) {
  const session = await requireAccess("financials");
  const id = str(f, "invoiceId");
  if (!canDeleteInvoice(session.user.role.key)) fail(`/invoices/${id}`, new Error("Only an owner or admin can delete an invoice. You can void it instead."));
  await ownInvoice(session, id);
  const inv = await db.invoice.findUnique({ where: { id }, select: { number: true, customerId: true } });
  if (!inv) redirect("/invoices");
  if (str(f, "confirm").replace(/^#/, "") !== String(inv.number)) fail(`/invoices/${id}`, new Error(`Type ${inv.number} in the box to confirm deleting this invoice.`));
  try { await deleteInvoice(id, str(f, "reason"), session.user.id); } catch (e) { fail(`/invoices/${id}`, e); }
  refresh();
  revalidatePath("/contracts", "layout");
  redirect(`/customers/${inv.customerId}?deleted=invoice`);
}

/** Owner and Admin only: removes one payment and works the invoice's balance out again. */
export async function deletePaymentAction(f: FormData) {
  const session = await requireAccess("financials");
  const id = str(f, "invoiceId"), paymentId = str(f, "paymentId");
  if (!canDeleteInvoice(session.user.role.key)) fail(`/invoices/${id}`, new Error("Only an owner or admin can delete a payment."));
  await ownInvoice(session, id);
  const pay = await db.payment.findUnique({ where: { id: paymentId }, select: { invoiceId: true } });
  if (!pay || pay.invoiceId !== id) fail(`/invoices/${id}`, new Error("That payment was already removed."));
  try { await deletePayment(paymentId, str(f, "reason"), session.user.id); } catch (e) { fail(`/invoices/${id}`, e); }
  refresh(id);
  revalidatePath("/contracts", "layout");
  redirect(`/invoices/${id}?ok=${encodeURIComponent("Payment deleted. The invoice balance was updated.")}`);
}

/** Final payment: charge the card the customer saved (and authorized) when they paid their deposit online. */
export async function chargeSavedCardAction(f: FormData) {
  const session = await requireAccess("financials", "create");
  const id = str(f, "invoiceId");
  await ownInvoice(session, id);
  let msg = "";
  try {
    const { chargeSavedCard } = await import("@/lib/patriot");
    const r = await chargeSavedCard(id, str(f, "cardId"), session.user.name);
    msg = `Charged ${usd(r.amount, 2)} to the card on file.`;
  } catch (e) { fail(`/invoices/${id}`, e); }
  refresh(id);
  redirect(`/invoices/${id}?ok=${encodeURIComponent(msg)}`);
}

export async function removeSavedCardAction(f: FormData) {
  const session = await requireAccess("financials", "create");
  const id = str(f, "invoiceId");
  await ownInvoice(session, id);
  const card = await db.savedCard.findUnique({ where: { id: str(f, "cardId") }, select: { id: true, customerId: true } });
  const inv = await db.invoice.findUnique({ where: { id }, select: { customerId: true } });
  if (card && inv && card.customerId === inv.customerId) {
    const { removeSavedCard } = await import("@/lib/patriot");
    await removeSavedCard(card.id, session.user.id, session.user.name);
  }
  refresh(id);
  redirect(`/invoices/${id}?ok=${encodeURIComponent("Saved card removed.")}`);
}
