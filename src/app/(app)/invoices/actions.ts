"use server";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { requireAccess } from "@/lib/auth";
import { assertCustomer, ownInvoice, ownJob } from "@/lib/scope";
import { createInvoice, markInvoiceSent, recordPayment, voidInvoice } from "@/lib/invoices";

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
