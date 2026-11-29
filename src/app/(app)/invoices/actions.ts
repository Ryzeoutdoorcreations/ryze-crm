"use server";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { requireAccess } from "@/lib/auth";
import { assertCustomer, ownInvoice, ownJob } from "@/lib/scope";
import { createInvoice, markInvoiceSent, recordPayment, voidInvoice } from "@/lib/invoices";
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
  const session = await requireAccess("financials", "delete");
  const id = str(f, "invoiceId");
  await ownInvoice(session, id);
  try { await voidInvoice(id, str(f, "reason"), session.user.id); } catch (e) { fail(`/invoices/${id}`, e); }
  refresh(id);
}
