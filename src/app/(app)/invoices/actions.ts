"use server";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { requireAccess } from "@/lib/auth";
import { assertCustomer, ownInvoice, ownJob } from "@/lib/scope";
import { billJobberRest, createInvoice, deleteInvoice, deletePayment, markInvoiceSent, recordPayment, restoreInvoice, voidInvoice } from "@/lib/invoices";
import { canDeleteInvoice, canVoidInvoice } from "@/lib/permissions";
import { db } from "@/lib/db";
import { invoiceToken } from "@/lib/invoice-view";
import { emailCustomer, siteUrl } from "@/lib/email";
import { usd } from "@/lib/format";

const str = (f: FormData, k: string) => String(f.get(k) ?? "").trim();
const money = (f: FormData, k: string) => Number(str(f, k).replace(/[$,\s]/g, ""));
const refresh = (id?: string) => { revalidatePath("/invoices"); if (id) revalidatePath(`/invoices/${id}`); revalidatePath("/jobs", "layout"); revalidatePath("/customers", "layout"); revalidatePath("/pipeline"); revalidatePath("/contracts", "layout"); };
const fail = (path: string, e: unknown) => redirect(`${path}${path.includes("?") ? "&" : "?"}error=${encodeURIComponent((e as Error).message)}`);

export async function createInvoiceAction(f: FormData) {
  const session = await requireAccess("financials", "create");
  const jobId = str(f, "jobId") || null, customerId = str(f, "customerId");
  const back = str(f, "back") || "/invoices";
  if (jobId) await ownJob(session, jobId); else await assertCustomer(session, customerId);
  const due = str(f, "dueAt");
  // Line items (customer page "New invoice"): itemName/itemQty/itemPrice/itemDesc, one of each per row.
  const all = (k: string) => f.getAll(k).map((v) => String(v).trim());
  const names = all("itemName"), qtys = all("itemQty"), prices = all("itemPrice"), descs = all("itemDesc");
  const items = names.map((name, i) => ({ name, description: descs[i] || null, price: prices[i] ?? "",
    quantity: Number((qtys[i] || "1").replace(/[,\s]/g, "")), unitPrice: Number((prices[i] || "0").replace(/[$,\s]/g, "")) }))
    .filter((l) => l.name || l.price); // skip blank rows
  const send = str(f, "then") === "collect";
  let id: string;
  try {
    if (items.some((l) => l.name && !Number.isFinite(l.unitPrice))) throw new Error("Check the prices: one isn't a number.");
    if (names.length && !items.length) throw new Error("Add at least one item with a price.");
    if (items.some((l) => !l.name)) throw new Error("Every item with a price needs a name.");
    id = (await createInvoice({ customerId, jobId, kind: str(f, "kind") || "standard", subject: str(f, "subject"), amount: money(f, "amount"),
      dueAt: due ? new Date(`${due}T23:59:00-07:00`) : null, items: names.length ? items : undefined, send }, session.user.id)).id;
  } catch (e) { fail(back, e); }
  refresh();
  redirect(`/invoices/${id!}${send ? "?collect=1#pay" : ""}`);
}

export async function sendInvoiceAction(f: FormData) {
  const session = await requireAccess("financials", "edit");
  const id = str(f, "invoiceId");
  await ownInvoice(session, id);
  try { await markInvoiceSent(id, session.user.id); } catch (e) { fail(`/invoices/${id}`, e); }
  refresh(id);
}

/** A Jobber invoice still open after leaving Jobber: bill the balance with a new RyzeOS invoice. */
export async function billJobberRestAction(f: FormData) {
  const session = await requireAccess("financials", "create");
  const id = str(f, "invoiceId");
  await ownInvoice(session, id);
  let newId = "";
  try { newId = (await billJobberRest(id, session.user.id)).id; } catch (e) { fail(`/invoices/${id}`, e); }
  refresh(id);
  redirect(`/invoices/${newId}?ok=${encodeURIComponent("New RyzeOS invoice made for the Jobber balance. It's a draft: email it or mark it sent.")}`);
}

/** Emails the customer their invoice link (and marks a draft as sent). */
export async function emailInvoiceAction(f: FormData) {
  const session = await requireAccess("financials", "edit");
  const id = str(f, "invoiceId");
  await ownInvoice(session, id);
  let inv: Awaited<ReturnType<typeof markInvoiceSent>>;
  try { inv = await markInvoiceSent(id, session.user.id); } catch (e) { return fail(`/invoices/${id}`, e); }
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
  await ownInvoice(session, id);
  const back = await customerBack(f, id);
  const no = (msg: string) => back ? redirect(`${back}?qderror=${encodeURIComponent(msg)}#invoices`) : fail(`/invoices/${id}`, new Error(msg));
  if (!canVoidInvoice(session.perms)) no("Your role can't void invoices. Ask an owner or admin.");
  try { await voidInvoice(id, str(f, "reason"), session.user.id); } catch (e) { no((e as Error).message); }
  refresh(id);
  if (back) redirect(`${back}?voided=invoice&n=${(await db.invoice.findUnique({ where: { id }, select: { number: true } }))?.number ?? ""}#invoices`);
  redirect(`/invoices/${id}?ok=${encodeURIComponent("Invoice voided. It no longer counts anywhere. You can undo it from this page.")}`);
}

/** The customer page's quick delete/void sends `back`; only that customer's own page is accepted. */
async function customerBack(f: FormData, invoiceId: string) {
  const back = str(f, "back");
  if (!back) return null;
  const inv = await db.invoice.findUnique({ where: { id: invoiceId }, select: { customerId: true } });
  return inv && back === `/customers/${inv.customerId}` ? back : null;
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

/** Owner and Admin only. The person types the invoice number to confirm, except from the customer page's quick delete
 *  (`quick`), which only works on an invoice with no payments on it. */
export async function deleteInvoiceAction(f: FormData) {
  const session = await requireAccess("financials");
  const id = str(f, "invoiceId");
  await ownInvoice(session, id);
  const back = await customerBack(f, id);
  const no = (msg: string) => back ? redirect(`${back}?qderror=${encodeURIComponent(msg)}#invoices`) : fail(`/invoices/${id}`, new Error(msg));
  if (!canDeleteInvoice(session.user.role.key)) no("Only an owner or admin can delete an invoice. You can void it instead.");
  const inv = await db.invoice.findUnique({ where: { id }, select: { number: true, customerId: true, paid: true, _count: { select: { payments: true } } } });
  if (!inv) redirect(back ?? "/invoices");
  const quick = !!back && str(f, "quick") === "1";
  if (quick && (Number(inv.paid) > 0 || inv._count.payments > 0))
    no(`Invoice #${inv.number} has payments on it, so it can't be quick-deleted. Void it, or open it to delete it for good.`);
  if (!quick && str(f, "confirm").replace(/^#/, "") !== String(inv.number)) no(`Type ${inv.number} in the box to confirm deleting this invoice.`);
  try { await deleteInvoice(id, str(f, "reason") || (quick ? "Deleted from the customer page (no payments on it)" : ""), session.user.id); } catch (e) { no((e as Error).message); }
  refresh();
  revalidatePath("/contracts", "layout");
  redirect(`/customers/${inv.customerId}?deleted=invoice&n=${inv.number}${back ? "#invoices" : ""}`);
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
    const { parseMoney } = await import("@/lib/pay-amount");
    // The amount box (David 2026-12-16): empty or unchanged = what's owed now.
    const typed = parseMoney(f.get("amount"));
    const r = await chargeSavedCard(id, str(f, "cardKey"), session.user.name, Number.isFinite(typed) ? typed : null);
    msg = `Charged ${usd(r.amount, 2)} to the card on file.`;
  } catch (e) { fail(`/invoices/${id}`, e); }
  refresh(id);
  redirect(`/invoices/${id}?ok=${encodeURIComponent(msg)}`);
}

/** Refund a card payment taken through RyzeOS back to the customer's card (Owner/Admin, like deleting a payment). */
export async function refundCardPaymentAction(f: FormData) {
  const session = await requireAccess("financials");
  const id = str(f, "invoiceId"), paymentId = str(f, "paymentId");
  if (!canDeleteInvoice(session.user.role.key)) fail(`/invoices/${id}`, new Error("Only an owner or admin can refund a payment."));
  await ownInvoice(session, id);
  const pay = await db.payment.findUnique({ where: { id: paymentId }, select: { invoiceId: true } });
  if (!pay || pay.invoiceId !== id) fail(`/invoices/${id}`, new Error("That payment isn't on this invoice anymore."));
  const full = str(f, "how") !== "part";
  // A partial refund can be for one line on the invoice: its total is the amount unless a different amount is typed.
  const itemId = full ? "" : str(f, "itemId");
  const item = itemId ? await db.invoiceLineItem.findFirst({ where: { id: itemId, invoiceId: id }, select: { name: true, total: true } }) : null;
  let amount = full ? null : money(f, "amount");
  if (!full && !(amount! > 0) && item) amount = Number(item.total);
  if (!full && !(amount! > 0)) fail(`/invoices/${id}`, new Error("Enter the amount to refund, or pick the item it's for."));
  let msg = "";
  try {
    const { refundCardPayment } = await import("@/lib/patriot");
    const r = await refundCardPayment(paymentId, amount, str(f, "reason"), session.user.name, item?.name ?? null);
    msg = `${usd(r.amount, 2)} ${r.kind} back to the customer's card. The invoice balance was updated.`;
  } catch (e) { fail(`/invoices/${id}`, e); }
  refresh(id);
  revalidatePath("/contracts", "layout");
  redirect(`/invoices/${id}?ok=${encodeURIComponent(msg)}`);
}

export async function removeSavedCardAction(f: FormData) {
  const session = await requireAccess("financials", "create");
  const id = str(f, "invoiceId");
  await ownInvoice(session, id);
  const inv = await db.invoice.findUnique({ where: { id }, select: { customerId: true } });
  if (inv) {
    try {
      const { removeSavedCard } = await import("@/lib/patriot");
      await removeSavedCard(inv.customerId, str(f, "cardKey"), session.user.id, session.user.name);
    } catch (e) { fail(`/invoices/${id}`, e); }
  }
  refresh(id);
  redirect(`/invoices/${id}?ok=${encodeURIComponent("Saved card removed.")}`);
}
