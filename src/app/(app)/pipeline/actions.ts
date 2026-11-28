"use server";
import { revalidatePath } from "next/cache";
import { requireAccess } from "@/lib/auth";
import { ownOpportunity } from "@/lib/scope";
import { moveDeal } from "@/lib/sales-flow";

export async function moveOpportunity(opportunityId: string, stageId: string, reason?: string) {
  const session = await requireAccess("pipeline", "edit");
  const { user } = session;
  await ownOpportunity(session, opportunityId);
  const project = await moveDeal(opportunityId, stageId, { userId: user.id, reason });
  revalidatePath("/pipeline");
  if (project) revalidatePath("/production");
}
