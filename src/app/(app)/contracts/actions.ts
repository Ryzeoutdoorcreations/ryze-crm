"use server";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { requireAccess } from "@/lib/auth";
import { ownContract, ownQuote } from "@/lib/scope";
import { createContractFromQuote, decideDepositWaiver, markFinancingApproved, recordDeposit, requestDepositWaiver, markFinancingDeclined, scheduleInstall, sendContract, switchPaymentMethod, voidContract, withdrawDepositWaiver } from "@/lib/contracts";
import { can } from "@/lib/permissions";
import { db } from "@/lib/db";
import { emailCustomer, siteUrl } from "@/lib/email";

const str = (f: FormData, k: string) => String(f.get(k) ?? "").trim();
const money = (f: FormData, k: string) => Number(str(f, k).replace(/[$,]/g, ""));

function refresh(id: string) {
  revalidatePath(`/contracts/${id}`);
  revalidatePath("/contracts");
  revalidatePath("/pipeline");
  revalidatePath("/production");
}

export async function createContract(formData: FormData) {
  const session = await requireAccess("contracts", "create");
  const { user } = session;
  await ownQuote(session, str(formData, "quoteId"));
  const deposit = str(formData, "depositAmount");
  let id: string;
  try {
    id = (await createContractFromQuote(str(formData, "quoteId"), {
      paymentMethod: str(formData, "paymentMethod") === "financing" ? "financing" : "cash",
      depositAmount: deposit ? money(formData, "depositAmount") : undefined }, user.id)).id;
  } catch (e) {
    redirect(`/quotes/${str(formData, "quoteId")}?delerror=${encodeURIComponent((e as Error).message)}`);
  }
  redirect(`/contracts/${id}`);
}

export async function sendContractAction(formData: FormData) {
  const session = await requireAccess("contracts", "edit");
  const { user } = session;
  const id = str(formData, "contractId");
  await ownContract(session, id);
  const token = await sendContract(id, user.id);
  const c = await db.contract.findUniqueOrThrow({ where: { id }, select: { number: true, title: true, customerId: true, opportunityId: true } });
  const r = await emailCustomer({ customerId: c.customerId, userId: user.id, opportunityId: c.opportunityId,
    subject: `Your Ryze Outdoor Creations contract is ready to sign`,
    paragraphs: [`Your contract${c.title ? ` for ${c.title}` : ""} is ready.`, "Open the link below to read it over, sign it on your phone or computer, and choose how you'd like to pay."],
    button: { label: "Review and sign", url: `${siteUrl()}/c/${token}` }, log: `contract #${c.number} to sign` });
  refresh(id);
  redirect(`/contracts/${id}?${r.sent ? `ok=${encodeURIComponent(`Emailed to ${r.to}.`)}` : `error=${encodeURIComponent(r.reason)}`}`);
}

export async function financingApprovedAction(formData: FormData) {
  const session = await requireAccess("contracts", "edit");
  const { user } = session;
  const id = str(formData, "contractId");
  await ownContract(session, id);
  await markFinancingApproved(id, user.id);
  refresh(id);
}

export async function recordDepositAction(formData: FormData) {
  const session = await requireAccess("financials", "create");
  const { user } = session;
  const id = str(formData, "contractId");
  await ownContract(session, id);
  const when = str(formData, "receivedAt");
  await recordDeposit(id, { amount: money(formData, "amount"), method: str(formData, "method") || "card", reference: str(formData, "reference"),
    receivedAt: when ? new Date(`${when}T12:00:00-07:00`) : new Date() }, user.id);
  refresh(id);
}

/** The lender didn't approve the customer: switch to cash, or try another lender. */
export async function financingDeclinedAction(formData: FormData) {
  const session = await requireAccess("contracts", "edit");
  const id = str(formData, "contractId");
  await ownContract(session, id);
  const next = str(formData, "next");
  let msg = "";
  try {
    await markFinancingDeclined(id, next === "cash" ? { cash: true } : { lender: next }, session.user.id);
    msg = `ok=${encodeURIComponent(next === "cash" ? "Switched to a cash deal." : `Now financing with ${next}. Mark it approved once ${next} approves.`)}`;
  } catch (e) {
    msg = `error=${encodeURIComponent((e as Error).message)}`;
  }
  refresh(id);
  redirect(`/contracts/${id}?${msg}`);
}

/** A rep switches a signed deal between card/check and GoodLeap financing (deposit, invoice and fees follow). */
export async function switchPaymentAction(formData: FormData) {
  const session = await requireAccess("contracts", "edit");
  const { user } = session;
  const id = str(formData, "contractId");
  await ownContract(session, id);
  const method = str(formData, "method") === "financing" ? "financing" : "cash";
  let msg = "";
  try {
    const r = await switchPaymentMethod(id, method, str(formData, "reason").slice(0, 300), user.id);
    if (r.changed) msg = `ok=${encodeURIComponent(`Changed to ${method === "financing" ? "GoodLeap financing" : "card/check"}. ${r.owed > 0 ? `${r.paid > 0 ? "$" + r.owed.toFixed(2) + " more" : "A $" + r.owed.toFixed(2)} deposit is due.` : "The deposit is covered."}`)}`;
  } catch (e) {
    msg = `error=${encodeURIComponent((e as Error).message)}`;
  }
  refresh(id);
  redirect(`/contracts/${id}${msg ? `?${msg}` : ""}`);
}

export async function voidContractAction(formData: FormData) {
  const session = await requireAccess("contracts", "delete");
  const { user } = session;
  const id = str(formData, "contractId");
  await ownContract(session, id);
  await voidContract(id, str(formData, "reason"), user.id);
  refresh(id);
}

/** Ask to go ahead without the deposit, or (managers) approve / decline that. */
export async function depositWaiverAction(formData: FormData) {
  const decision = str(formData, "decision");
  const session = await requireAccess("contracts", decision && decision !== "withdraw" ? "view" : "edit");
  const id = str(formData, "contractId");
  await ownContract(session, id);
  if (decision === "withdraw") await withdrawDepositWaiver(id, session.user.id);
  else if (decision) {
    if (!can(session.perms, "quotes", "approve")) throw new Error("Only a manager can approve skipping the deposit.");
    await decideDepositWaiver(id, decision === "approve", session.user.id);
  } else await requestDepositWaiver(id, str(formData, "reason"), session.user.id);
  refresh(id);
}

/** The rep picks the install date: the deal is won and the project lands in production (Scheduled By Rep). */
export async function scheduleInstallAction(formData: FormData) {
  const session = await requireAccess("contracts", "edit");
  const id = str(formData, "contractId");
  await ownContract(session, id);
  try { await scheduleInstall(id, str(formData, "day"), session.user.id); }
  catch (e) { redirect(`/contracts/${id}?error=${encodeURIComponent((e as Error).message)}`); }
  refresh(id);
}
