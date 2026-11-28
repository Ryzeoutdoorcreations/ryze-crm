"use server";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { requireAccess } from "@/lib/auth";
import { createContractFromQuote, markFinancingApproved, recordDeposit, sendContract, voidContract } from "@/lib/contracts";

const str = (f: FormData, k: string) => String(f.get(k) ?? "").trim();
const money = (f: FormData, k: string) => Number(str(f, k).replace(/[$,]/g, ""));

function refresh(id: string) {
  revalidatePath(`/contracts/${id}`);
  revalidatePath("/contracts");
  revalidatePath("/pipeline");
  revalidatePath("/production");
}

export async function createContract(formData: FormData) {
  const { user } = await requireAccess("contracts", "create");
  const deposit = str(formData, "depositAmount");
  const c = await createContractFromQuote(str(formData, "quoteId"), {
    paymentMethod: str(formData, "paymentMethod") === "financing" ? "financing" : "cash",
    depositAmount: deposit ? money(formData, "depositAmount") : undefined }, user.id);
  redirect(`/contracts/${c.id}`);
}

export async function sendContractAction(formData: FormData) {
  const { user } = await requireAccess("contracts", "edit");
  const id = str(formData, "contractId");
  await sendContract(id, user.id);
  refresh(id);
}

export async function financingApprovedAction(formData: FormData) {
  const { user } = await requireAccess("contracts", "edit");
  const id = str(formData, "contractId");
  await markFinancingApproved(id, user.id);
  refresh(id);
}

export async function recordDepositAction(formData: FormData) {
  const { user } = await requireAccess("financials", "create");
  const id = str(formData, "contractId");
  const when = str(formData, "receivedAt");
  await recordDeposit(id, { amount: money(formData, "amount"), method: str(formData, "method") || "card", reference: str(formData, "reference"),
    receivedAt: when ? new Date(`${when}T12:00:00-07:00`) : new Date() }, user.id);
  refresh(id);
}

export async function voidContractAction(formData: FormData) {
  const { user } = await requireAccess("contracts", "delete");
  const id = str(formData, "contractId");
  await voidContract(id, str(formData, "reason"), user.id);
  refresh(id);
}
