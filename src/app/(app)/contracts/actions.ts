"use server";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { requireAccess } from "@/lib/auth";
import { ownContract, ownQuote } from "@/lib/scope";
import { createContractFromQuote, decideDepositWaiver, markFinancingApproved, recordDeposit, requestDepositWaiver, scheduleInstall, sendContract, voidContract } from "@/lib/contracts";
import { can } from "@/lib/permissions";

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
  await sendContract(id, user.id);
  refresh(id);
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
  const session = await requireAccess("contracts", decision ? "view" : "edit");
  const id = str(formData, "contractId");
  await ownContract(session, id);
  if (decision) {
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
  await scheduleInstall(id, str(formData, "day"), session.user.id);
  refresh(id);
}
